"""계산과 해석 시험. 어느 컴퓨터에서나 돈다.

    python3 -m unittest discover -s mac-monitor/tests

macOS에서 돌리면 실제 장치를 재는 시험까지 함께 돈다.
"""
import io
import json
import os
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import monitor

# powermetrics 출력의 형식을 그대로 줄인 것. CPU의 freq_hz는 Hz, GPU의 freq_hz는 MHz다.
SAMPLE = b"""<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>elapsed_ns</key><integer>1000000000</integer>
<key>processor</key><dict>
<key>clusters</key><array>
<dict><key>name</key><string>E-Cluster</string><key>cpus</key><array>
<dict><key>cpu</key><integer>0</integer><key>freq_hz</key><real>1046150000</real><key>dvfm_states</key><array>
<dict><key>freq</key><integer>600</integer></dict><dict><key>freq</key><integer>2064</integer></dict></array></dict></array></dict>
<dict><key>name</key><string>P-Cluster</string><key>cpus</key><array>
<dict><key>cpu</key><integer>1</integer><key>freq_hz</key><real>3204000000</real><key>dvfm_states</key><array>
<dict><key>freq</key><integer>600</integer></dict><dict><key>freq</key><integer>3204</integer></dict></array></dict></array></dict>
</array>
<key>cpu_power</key><real>4407.73</real><key>gpu_power</key><real>15.3528</real><key>ane_power</key><real>0</real>
</dict>
<key>thermal_pressure</key><string>Nominal</string>
<key>gpu</key><dict><key>freq_hz</key><real>714.836</real><key>idle_ratio</key><real>0.75</real></dict>
</dict>
</plist>
"""

VM_STAT = """Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               10000.
Pages active:                            200000.
Pages inactive:                          190000.
Pages speculative:                         1000.
Pages throttled:                              0.
Pages wired down:                        100000.
Pages purgeable:                           5000.
"Translation faults":                 123456789.
File-backed pages:                       150000.
Anonymous pages:                         241000.
Pages stored in compressor:              300000.
Pages occupied by compressor:             80000.
"""

BATTERY = {"CurrentCapacity": 80, "MaxCapacity": 100, "AppleRawMaxCapacity": 4000, "Voltage": 12000,
           "InstantAmperage": -1000, "ExternalConnected": False, "IsCharging": False}


class Calculation(unittest.TestCase):
    def test_usage_is_busy_time_over_total_time(self):
        self.assertEqual(monitor.usage_between([(0, 0, 0, 0)], [(20, 5, 75, 0)]), [0.25])
        self.assertEqual(monitor.usage_between([(5, 5, 5, 5)], [(5, 5, 5, 5)]), [0.0])

    def test_usage_survives_counter_wraparound(self):
        self.assertEqual(monitor.usage_between([(2**32 - 10, 0, 0, 0)], [(40, 0, 50, 0)]), [0.5])

    def test_battery_drain(self):
        b = monitor.parse_battery([BATTERY])
        self.assertEqual((b["watts"], b["rate"], b["hours"]), (12.0, 25.0, 3.2))   # 12V x 1A, 1000/4000, 80/25

    def test_battery_negative_current_written_as_unsigned(self):
        self.assertEqual(monitor.parse_battery([dict(BATTERY, InstantAmperage=2**64 - 1000)])["watts"], 12.0)

    def test_battery_charging_has_no_drain_rate(self):
        b = monitor.parse_battery([dict(BATTERY, InstantAmperage=2000, ExternalConnected=True, IsCharging=True)])
        self.assertEqual((b["watts"], b["rate"], b["hours"], b["charging"]), (-24.0, None, None, True))

    def test_battery_capacity_in_the_places_macos_27_uses(self):
        moved = {k: v for k, v in BATTERY.items() if k != "AppleRawMaxCapacity"}
        inner = {"BatteryData": {"AppleRawMaxCapacity": 4000}}
        self.assertEqual(monitor.parse_battery([dict(moved, **inner)])["rate"], 25.0)
        self.assertEqual(monitor.parse_battery([moved], [inner])["rate"], 25.0)
        self.assertIsNone(monitor.parse_battery([moved])["rate"])        # 없으면 지어내지 않는다

    def test_no_battery(self):
        self.assertIsNone(monitor.parse_battery([]))
        self.assertIsNone(monitor.parse_battery([{"BatteryInstalled": False}]))

    def test_memory_adds_up_to_total(self):
        total = 16 * 2**30
        m = monitor.parse_memory(VM_STAT, {"vm.swapusage": "total = 2048.00M  used = 1024.00M  free = 1024.00M",
                                           "kern.memorystatus_vm_pressure_level": "2"}, total)
        self.assertEqual(m["app"], (241000 - 5000) * 16384)
        self.assertEqual(m["cache"], (150000 + 5000) * 16384)
        self.assertEqual(sum(m[k] for k in ("app", "wired", "compressed", "cache", "free")), total)
        self.assertEqual((m["swap"], m["pressure"]), (2**30, 1))


class Powermetrics(unittest.TestCase):
    def test_units(self):
        p = monitor.parse_powermetrics(SAMPLE)
        self.assertEqual(p["clocks"], {0: (1046, 2064), 1: (3204, 3204)})
        self.assertEqual((p["cpu_w"], p["gpu_w"], p["npu_w"]), (4.408, 0.015, 0.0))
        self.assertEqual((p["gpu_use"], p["gpu_mhz"], p["thermal"]), (0.25, 715, "Nominal"))

    def test_missing_power_is_none_not_zero(self):
        p = monitor.parse_powermetrics(SAMPLE.replace(b"ane_power", b"something_else"))
        self.assertIsNone(p["npu_w"])

    def test_key_without_value_and_nan(self):
        broken = SAMPLE.replace(b"<key>idle_ratio</key><real>0.75</real>", b"<key>idle_ratio</key>")
        self.assertIsNone(monitor.parse_powermetrics(broken)["gpu_use"])
        self.assertIsNone(monitor.parse_powermetrics(SAMPLE.replace(b"0.75", b"nan"))["gpu_use"])

    def test_stream_is_cut_into_samples(self):
        parts = list(monitor.split_plists(io.BytesIO(SAMPLE + b"\0" + SAMPLE + b"<?xml unfinished")))
        self.assertEqual(len(parts), 2)
        self.assertEqual(monitor.parse_powermetrics(parts[1])["cpu_w"], 4.408)


class CoreNames(unittest.TestCase):
    LEVELS = [("Performance", 2), ("Efficiency", 2)]

    def names(self, *args):
        return [c["name"] for c in monitor.name_cores(*args)]

    def test_by_cluster_type(self):
        self.assertEqual(self.names(4, self.LEVELS, {0: "P", 1: "E", 2: "P", 3: "E"}),
                         ["성능 1", "효율 1", "성능 2", "효율 2"])

    def test_without_cluster_type_efficiency_comes_first(self):
        self.assertEqual(self.names(4, self.LEVELS, {}), ["효율 1", "효율 2", "성능 1", "성능 2"])

    def test_three_kinds_and_unknown(self):
        levels = [("Super", 1), ("Performance", 1), ("Efficiency", 1)]
        self.assertEqual(self.names(3, levels, {0: "E", 1: "P", 2: "M"}), ["효율 1", "슈퍼 1", "성능 1"])
        self.assertEqual(self.names(2, [("Standard", 2)], {}), ["코어 1", "코어 2"])


@unittest.skipUnless(sys.platform == "darwin", "macOS에서만")
class RealMac(unittest.TestCase):
    """--basic으로 실제로 켜서, 코어에 일을 시키면 숫자가 오르는지 본다."""

    @classmethod
    def setUpClass(cls):
        script = os.path.join(os.path.dirname(monitor.__file__), "monitor.py")
        cls.program = subprocess.Popen([sys.executable, "-u", script, "--basic", "--no-browser", "--port", "8790"],
                                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        for line in cls.program.stdout:
            if b"http://" in line:
                cls.address = line.decode().split()[-1]
                break
        time.sleep(4)

    @classmethod
    def tearDownClass(cls):
        cls.program.terminate()
        cls.program.wait()
        cls.program.stdout.close()

    def get(self, path, **headers):
        with urllib.request.urlopen(urllib.request.Request(self.address + path, headers=headers)) as r:
            return r.read()

    def samples(self):
        return json.loads(self.get("/api/samples"))

    def test_page_and_values(self):
        self.assertIn(b"<title>", self.get("/"))
        data = self.samples()
        last = data["samples"][-1]
        self.assertEqual(len(data["info"]["cores"]), os.cpu_count())
        self.assertEqual(len(last["cores"]), os.cpu_count())
        self.assertIn(last["memory"]["pressure"], (0, 1, 2))
        parts = sum(last["memory"][k] for k in ("app", "wired", "compressed", "cache", "free"))
        self.assertAlmostEqual(parts / data["info"]["memory"], 1, delta=0.05)

    def check_device(self, name, value):
        """값이 비었을 때 가상 머신이면 '제외', 실제 Mac이면 실패로 다룬다."""
        if value is None and monitor.sysctl("kern.hv_vmm_present").get("kern.hv_vmm_present") == "1":
            self.skipTest(f"가상 머신이라 {name} 값이 없음")
        self.assertIsNotNone(value, name)

    def test_thermal_pressure(self):
        self.check_device("발열 압박", self.samples()["samples"][-1]["thermal"])

    def test_gpu_use(self):
        use = self.samples()["samples"][-1]["gpu"]["use"]
        self.check_device("GPU 사용률", use)
        self.assertTrue(0 <= use <= 1, use)

    def test_every_core_rises_under_load(self):
        busy = [subprocess.Popen(["/usr/bin/yes"], stdout=subprocess.DEVNULL) for _ in range(os.cpu_count())]
        try:
            time.sleep(4)
            for core in self.samples()["samples"][-1]["cores"]:
                self.assertGreater(core["use"], 0.7)
        finally:
            for process in busy:
                process.kill()
                process.wait()

    def test_other_host_names_are_refused(self):
        with self.assertRaises(urllib.error.HTTPError) as caught:
            self.get("/api/samples", Host="evil.example")
        self.assertEqual(caught.exception.code, 403)
        caught.exception.close()


if __name__ == "__main__":
    unittest.main()
