#!/usr/bin/env python3
"""내 Mac의 CPU 코어, GPU, NPU, 메모리, 배터리를 1초마다 재서 브라우저에 보여 준다.

실행:  python3 monitor.py          (맥 암호를 한 번 묻는다)
       python3 monitor.py --basic  (암호 없이. 클럭과 전력은 나오지 않는다)
       python3 monitor.py --check  (한 번만 재서 터미널에 글자로 보여 준다)

흐름:  [측정 스레드] 1초마다 make_sample() -> history에 쌓기
       [웹 서버]     브라우저가 "N번 이후 것 주세요" 하면 history에서 꺼내 준다

macOS에 들어 있는 python3(3.9)만으로 돈다. 따로 설치할 것이 없다.
"""
import argparse
import collections
import ctypes
import http.server
import json
import math
import os
import plistlib
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
INTERVAL = 1.0          # 몇 초마다 잴지
KEEP = 900              # 몇 개까지 기억할지 (900개 = 15분)
BATTERY_EVERY = 5       # 배터리는 5번에 한 번만 읽는다. macOS가 값을 자주 바꾸지 않는다.


# ── 1. macOS 명령을 실행하고 결과를 읽는 도구 ─────────────────────────────

def run(*command):
    """명령을 실행해 출력(바이트)을 돌려준다. 실패하면 빈 값."""
    try:
        result = subprocess.run(
            command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=10,
            env=dict(os.environ, LC_ALL="C"))     # 숫자 표기가 언어 설정에 따라 바뀌지 않게
        return result.stdout
    except (OSError, subprocess.TimeoutExpired):
        return b""


def ioreg(*options):
    """ioreg(장치 목록) 결과를 파이썬 목록으로. 해당 장치가 없으면 빈 목록."""
    try:
        return plistlib.loads(run("/usr/sbin/ioreg", "-a", "-r", "-d", "1", *options))
    except Exception:     # 출력이 비었거나 형식이 다르면 '장치 없음'으로 다룬다
        return []


def sysctl(*names):
    """sysctl(시스템 설정값)을 {이름: 문자열}로."""
    pairs = (line.split(": ", 1) for line in run("/usr/sbin/sysctl", *names).decode().splitlines())
    return {pair[0]: pair[1] for pair in pairs if len(pair) == 2}


def number(value, digits=3):
    """반올림한 숫자. 숫자가 아니거나 NaN(계산 불가)이면 None."""
    if not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return round(value, digits or None)      # digits가 0이면 정수로


# ── 2. CPU: 코어마다 바빴던 시간의 비율 ───────────────────────────────────

class CoreTicks:
    """macOS 커널이 코어마다 세는 '바빴던 시간'과 '쉰 시간'. 활성 상태 보기와 같은 원천이다."""

    PROCESSOR_CPU_LOAD_INFO = 2

    def __init__(self):
        self.lib = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
        self.lib.mach_host_self.restype = ctypes.c_uint32
        self.lib.vm_deallocate.argtypes = [ctypes.c_uint32, ctypes.c_size_t, ctypes.c_size_t]
        self.host = self.lib.mach_host_self()
        self.task = ctypes.c_uint32.in_dll(self.lib, "mach_task_self_").value

    def read(self):
        """[(사용자, 시스템, 쉼, 우선순위 낮은 일), ...] 부팅 뒤 누적값."""
        cores = ctypes.c_uint32()
        array = ctypes.POINTER(ctypes.c_uint32)()
        length = ctypes.c_uint32()
        error = self.lib.host_processor_info(
            ctypes.c_uint32(self.host), self.PROCESSOR_CPU_LOAD_INFO,
            ctypes.byref(cores), ctypes.byref(array), ctypes.byref(length))
        if error:
            return []
        ticks = [tuple(array[i * 4:i * 4 + 4]) for i in range(cores.value)]
        # 커널이 빌려준 메모리를 돌려준다. 안 하면 1초마다 조금씩 샌다.
        address = ctypes.cast(array, ctypes.c_void_p).value
        self.lib.vm_deallocate(self.task, address, length.value * 4)
        return ticks


def usage_between(before, after):
    """두 시점의 누적값 차이로 코어별 사용률(0~1)을 구한다.

    사용률 = 바빴던 시간 / (바빴던 시간 + 쉰 시간)
    """
    result = []
    for old, new in zip(before, after):
        # 카운터는 32비트라 끝까지 차면 0으로 돌아간다. % 2**32 가 그 경우를 바로잡는다.
        user, system, idle, nice = [(b - a) % 2**32 for a, b in zip(old, new)]
        total = user + system + idle + nice
        result.append((user + system + nice) / total if total else 0.0)
    return result


# ── 3. powermetrics: 코어 클럭과 CPU·GPU·NPU 전력 (관리자 권한 필요) ─────

POWERMETRICS = ["/usr/bin/powermetrics", "-i", str(int(INTERVAL * 1000)), "-f", "plist",
                "--samplers", "cpu_power,gpu_power,thermal"]


def split_plists(pipe):
    """끝없이 이어지는 powermetrics 출력을 표본 하나씩 잘라 준다."""
    lines = []
    for line in pipe:
        lines.append(line)
        if line.strip() == b"</plist>":
            yield b"".join(lines).lstrip(b"\0")     # 표본 사이에는 0바이트가 끼어 있다
            lines = []


def load_plist(raw):
    try:
        return plistlib.loads(raw)
    except Exception:
        # powermetrics는 가끔 값 없이 이름(<key>)만 남긴다. 그런 이름을 지우고 다시 읽는다.
        return plistlib.loads(re.sub(rb"<key>[^<]*</key>\s*(?=<key>|</dict>)", b"", raw))


def to_mhz(value):
    """필드 이름은 모두 freq_hz지만 CPU는 Hz, GPU는 MHz로 나온다. 크기로 구분한다."""
    if not isinstance(value, (int, float)):
        return None
    return number(value / 1e6 if value > 1e5 else value, 0)


def parse_powermetrics(raw):
    """표본 하나에서 필요한 값만 꺼낸다. 전력 단위는 mW에서 W로 바꾼다."""
    data = load_plist(raw)
    processor = data.get("processor", {})
    seconds = data.get("elapsed_ns", 0) / 1e9

    def watts(name):
        if name + "_power" in processor:
            return number(processor[name + "_power"] / 1000)
        if name + "_energy" in processor and seconds:            # 예전 macOS: mJ / 초 = mW
            return number(processor[name + "_energy"] / seconds / 1000)
        return None

    clocks = {}
    for cluster in processor.get("clusters", []):
        for core in cluster.get("cpus", []):
            speeds = [to_mhz(state.get("freq")) or 0 for state in core.get("dvfm_states", [])]
            clocks[core.get("cpu")] = (to_mhz(core.get("freq_hz")), max(speeds, default=None))

    gpu = data.get("gpu", {})
    idle = number(gpu.get("idle_ratio"))
    return {
        "clocks": clocks,
        "cpu_w": watts("cpu"), "gpu_w": watts("gpu"), "npu_w": watts("ane"),
        "gpu_use": None if idle is None else number(1 - idle),
        "gpu_mhz": to_mhz(gpu.get("freq_hz")),
        "thermal": data.get("thermal_pressure"),
    }


def ask_password():
    """맥 암호를 묻는다. 암호는 sudo가 직접 받고 이 프로그램은 보지 못한다."""
    print("코어 클럭과 CPU·GPU·NPU 전력은 macOS에 들어 있는 powermetrics가 잽니다.\n"
          "이 도구만 관리자 권한이 필요합니다. 맥 로그인 암호를 넣으세요(글자는 보이지 않습니다).\n"
          "암호 없이 쓰려면 Ctrl+C를 누르세요.")
    try:
        return subprocess.run(["sudo", "-v"]).returncode == 0
    except (OSError, KeyboardInterrupt):
        print()
        return False


# ── 4. 암호 없이도 읽히는 것들: GPU, 발열 압박, 메모리, 배터리 ───────────

def read_gpu_use():
    for device in ioreg("-c", "IOAccelerator"):
        percent = device.get("PerformanceStatistics", {}).get("Device Utilization %")
        if percent is not None:
            return number(percent / 100)
    return None


class ThermalPressure:
    """macOS가 스스로 매긴 발열 압박 단계. 높으면 곧 클럭을 낮춘다는 뜻이다."""

    LEVELS = ["Nominal", "Moderate", "Heavy", "Trapping", "Sleeping"]

    def __init__(self):
        self.lib = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
        self.token = ctypes.c_int()
        self.ok = self.lib.notify_register_check(
            b"com.apple.system.thermalpressurelevel", ctypes.byref(self.token)) == 0

    def read(self):
        level = ctypes.c_uint64()
        if not self.ok or self.lib.notify_get_state(self.token, ctypes.byref(level)):
            return None
        return self.LEVELS[level.value] if level.value < len(self.LEVELS) else None


def parse_memory(vm_stat, settings, total):
    """vm_stat의 쪽(page) 수를 바이트로 바꾼다. 나누는 방식은 활성 상태 보기와 같다."""
    page_size = int(re.search(r"page size of (\d+)", vm_stat).group(1))
    pages = {name: int(count) for name, count in re.findall(r'"?([^":\n]+)"?:\s+(\d+)\.', vm_stat)}
    purgeable = pages.get("Pages purgeable", 0)
    memory = {
        "app": (pages["Anonymous pages"] - purgeable) * page_size,
        "wired": pages["Pages wired down"] * page_size,
        "compressed": pages["Pages occupied by compressor"] * page_size,
        "cache": (pages["File-backed pages"] + purgeable) * page_size,
    }
    memory["free"] = max(0, total - sum(memory.values()))
    swap = re.search(r"used = ([\d.]+)M", settings.get("vm.swapusage", ""))
    memory["swap"] = int(float(swap.group(1)) * 2**20) if swap else None
    # 커널 값 1, 2, 4 = 정상, 주의, 위험
    memory["pressure"] = {"1": 0, "2": 1, "4": 2}.get(
        settings.get("kern.memorystatus_vm_pressure_level"))
    return memory


def read_memory(total):
    try:
        return parse_memory(run("/usr/bin/vm_stat").decode(),
                            sysctl("vm.swapusage", "kern.memorystatus_vm_pressure_level"), total)
    except (AttributeError, KeyError):
        return None


def parse_battery(batteries, packs=()):
    """배터리 전압과 전류로 소모 전력(W)과 시간당 소모율(%)을 구한다.

    전력(W)     = 전압(V) x 전류(A)
    시간당 %    = 전류(mA) / 가득 찼을 때 용량(mAh) x 100
    남은 시간   = 남은 % / 시간당 %
    """
    if not batteries or batteries[0].get("BatteryInstalled") is False:
        return None
    battery = batteries[0]
    # macOS 27부터 용량 값이 안쪽 묶음으로 옮겨졌다. 세 곳을 차례로 찾는다.
    places = [battery, battery.get("BatteryData", {})] + [p.get("BatteryData", {}) for p in packs]

    def find(*names, among=(battery,)):
        for name in names:
            for place in among:
                if isinstance(place.get(name), int):
                    return place[name]
        return None

    current = find("InstantAmperage", "Amperage")
    if current is not None and current >= 2**63:     # 음수가 큰 양수로 표시되는 경우
        current -= 2**64
    volts = find("AppleRawBatteryVoltage", "Voltage")
    full = find("AppleRawMaxCapacity", "NominalChargeCapacity", among=places)
    level, level_max = find("CurrentCapacity"), find("MaxCapacity")
    percent = 100 * level / level_max if level is not None and level_max else None

    # macOS는 방전 전류를 음수로 준다. 여기서는 '소모'를 양수로 뒤집는다.
    drain = None if current is None else -current
    rate = 100 * drain / full if drain is not None and drain > 0 and full else None
    return {
        "percent": number(percent, 0),
        "plugged": bool(battery.get("ExternalConnected")),
        "charging": bool(battery.get("IsCharging")),
        "watts": number(drain * volts / 1e6, 2) if drain is not None and volts else None,
        "rate": number(rate, 1),
        "hours": number(percent / rate, 2) if rate and percent is not None else None,
        "updated": battery.get("UpdateTime"),
    }


def read_battery():
    batteries = ioreg("-c", "AppleSmartBattery")
    return parse_battery(batteries, ioreg("-c", "AppleSmartBatteryPack")) if batteries else None


# ── 5. 바뀌지 않는 정보: 기종, 칩, 코어 이름 ─────────────────────────────

KOREAN = {"Super": "슈퍼", "Performance": "성능", "Efficiency": "효율"}


def name_cores(count, levels, cluster_types):
    """코어 번호마다 종류와 이름을 붙인다.

    levels: [(종류 이름, 개수), ...] 가장 빠른 종류부터.
    cluster_types: {코어 번호: 'P' | 'M' | 'E'} (빠른 순서). 못 읽었으면 빈 사전.
    """
    kinds = [None] * count
    ranks = sorted(set(cluster_types.values()), key="PME".find)
    if len(cluster_types) == count and len(ranks) == len(levels):
        kinds = [levels[ranks.index(cluster_types[i])][0] for i in range(count)]
    elif len(levels) > 1 and sum(n for _, n in levels) == count:
        # 표시가 없으면 느린 코어가 앞 번호라고 가정한다(M1~M4의 배치).
        kinds = [name for name, n in reversed(levels) for _ in range(n)]
    seen = collections.Counter()
    cores = []
    for kind in kinds:
        seen[kind] += 1
        cores.append({"kind": kind if kind in KOREAN else None,
                      "name": f"{KOREAN.get(kind, '코어')} {seen[kind]}"})
    return cores


def read_info(core_count):
    basic = sysctl("hw.memsize", "hw.model", "hw.nperflevels", "machdep.cpu.brand_string")
    levels = []
    for i in range(int(basic.get("hw.nperflevels", 0))):
        key = f"hw.perflevel{i}."
        level = sysctl(key + "name", key + "logicalcpu")
        fallback = ["Performance", "Efficiency"][min(i, 1)]
        levels.append((level.get(key + "name", fallback), int(level.get(key + "logicalcpu", 0))))

    cluster_types = {}
    for device in ioreg("-c", "IOPlatformDevice"):
        match = re.fullmatch(r"cpu(\d+)", device.get("IORegistryEntryName", ""))
        kind = device.get("cluster-type")
        if match and isinstance(kind, bytes):
            cluster_types[int(match.group(1))] = kind.rstrip(b"\0").decode()

    # 이 보고서에는 일련번호도 있다. 기종 이름만 꺼내고 나머지는 버린다.
    try:
        report = json.loads(run("/usr/sbin/system_profiler", "SPHardwareDataType", "-json"))
        machine = report["SPHardwareDataType"][0]["machine_name"]
    except (ValueError, KeyError, IndexError):
        machine = basic.get("hw.model", "Mac")
    return {
        "machine": machine,
        "chip": basic.get("machdep.cpu.brand_string", ""),
        "macos": run("/usr/bin/sw_vers", "-productVersion").decode().strip(),
        "memory": int(basic.get("hw.memsize", 0)),
        "cores": name_cores(core_count, levels, cluster_types),
    }


# ── 6. 측정기: 위의 것들을 모아 1초에 표본 하나를 만든다 ─────────────────

class Monitor:
    def __init__(self, precise):
        self.precise = precise                 # True면 powermetrics까지 쓴다
        self.history = collections.deque(maxlen=KEEP)
        self.run_id = int(time.time())         # 프로그램을 다시 켰는지 브라우저가 알아보는 번호
        self.count = 0
        self.battery = None
        self.powermetrics = None
        self.stopping = False
        self.thermal = ThermalPressure()
        self.ticks = CoreTicks()
        self.last_ticks = self.ticks.read()
        self.info = read_info(len(self.last_ticks))

    def make_sample(self, power):
        """표본 하나. power는 parse_powermetrics의 결과이고, 암호 없이 쓸 때는 빈 사전이다."""
        now_ticks = self.ticks.read()
        usage = usage_between(self.last_ticks, now_ticks)
        self.last_ticks = now_ticks
        if self.count % BATTERY_EVERY == 0:
            self.battery = read_battery()
        self.count += 1
        clocks = power.get("clocks", {})
        return {
            "id": self.count,
            "t": number(time.time()),
            "cores": [{"use": number(use),
                       "mhz": clocks.get(i, (None, None))[0],
                       "max": clocks.get(i, (None, None))[1]} for i, use in enumerate(usage)],
            "gpu": {"use": power["gpu_use"] if power else read_gpu_use(),
                    "mhz": power.get("gpu_mhz")},
            "watts": {"cpu": power.get("cpu_w"), "gpu": power.get("gpu_w"),
                      "npu": power.get("npu_w")},
            "thermal": power.get("thermal") or self.thermal.read(),
            "memory": read_memory(self.info["memory"]),
            "battery": self.battery,
        }

    def samples(self):
        """표본을 끝없이 만든다. powermetrics가 멈추면 암호 없는 방식으로 이어 간다."""
        if self.precise:
            errors = tempfile.TemporaryFile()      # 파이프로 받으면 경고가 쌓였을 때 멈춘다
            self.powermetrics = subprocess.Popen(
                ["sudo", "-n"] + POWERMETRICS, stdout=subprocess.PIPE, stderr=errors)
            broken = 0
            for raw in split_plists(self.powermetrics.stdout):
                try:
                    power = parse_powermetrics(raw)
                except Exception as error:
                    broken += 1
                    if broken == 1:
                        print(f"powermetrics 출력을 읽지 못했습니다: {error}", file=sys.stderr)
                    if broken >= 5:
                        break
                    continue
                broken = 0
                yield self.make_sample(power)
            self.powermetrics.stdout.close()
            time.sleep(0.5)                        # Ctrl+C로 함께 꺼진 경우를 가려낸다
            if self.stopping:
                return
            errors.seek(0)
            reason = (errors.read().decode(errors="replace").strip().splitlines() or ["이유를 남기지 않음"])[-1]
            print(f"powermetrics가 멈춰 클럭과 전력 없이 계속합니다. ({reason})", file=sys.stderr)
            self.precise = False
        next_time = time.monotonic()
        while True:
            next_time = max(next_time + INTERVAL, time.monotonic())
            time.sleep(max(0, next_time - time.monotonic()))
            yield self.make_sample({})

    def run_forever(self):
        for sample in self.samples():
            self.history.append(sample)

    def stop(self):
        """powermetrics를 끈다. 관리자 권한으로 돌고 있어 직접 끌 수 없을 때가 있는데,
        이 프로그램이 끝나면 출력 통로가 닫혀 powermetrics도 다음 출력 때 스스로 끝난다."""
        self.stopping = True
        if self.powermetrics and self.powermetrics.poll() is None:
            try:
                self.powermetrics.terminate()
            except PermissionError:
                pass


# ── 7. 웹 서버: 이 Mac 안에서만 열린다 ───────────────────────────────────

def make_handler(monitor):
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            # 다른 웹사이트가 주소를 속여 이 서버를 읽는 것을 막는다(DNS 리바인딩).
            if self.headers.get("Host", "").rsplit(":", 1)[0] not in ("127.0.0.1", "localhost"):
                return self.reply(403, "text/plain", b"forbidden")
            url = urllib.parse.urlsplit(self.path)
            if url.path == "/":
                with open(os.path.join(HERE, "dashboard.html"), "rb") as page:
                    return self.reply(200, "text/html; charset=utf-8", page.read())
            if url.path == "/api/samples":
                query = dict(urllib.parse.parse_qsl(url.query))
                after = query.get("after", "0")
                same_run = query.get("run") == str(monitor.run_id)
                after = int(after) if same_run and after.isdigit() else 0
                body = {"run": monitor.run_id, "info": monitor.info, "precise": monitor.precise,
                        "samples": [s for s in list(monitor.history) if s["id"] > after]}
                return self.reply(200, "application/json", json.dumps(body).encode())
            return self.reply(404, "text/plain", b"not found")

        def reply(self, status, kind, body):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass        # 1초마다 오는 요청을 터미널에 찍지 않는다

    return Handler


def open_server(monitor, port):
    """port가 이미 쓰이고 있으면 다음 번호로 넘어간다."""
    for candidate in range(port, port + 20):
        try:
            return http.server.ThreadingHTTPServer(("127.0.0.1", candidate), make_handler(monitor))
        except OSError:
            continue
    sys.exit(f"{port}~{port + 19}번 포트가 모두 쓰이고 있습니다. --port로 다른 번호를 주세요.")


# ── 8. 시작 ──────────────────────────────────────────────────────────────

def print_check(monitor):
    """한 번 재서 글자로 보여 준다. 값이 비면 어디가 비었는지 바로 보인다."""
    sample = next(monitor.samples())
    show = lambda value, unit="": "읽지 못함" if value is None else f"{value}{unit}"
    percent = lambda value: "읽지 못함" if value is None else f"{value * 100:.0f}%"
    info = monitor.info
    print(f"\n{info['machine']}, {info['chip']}, 메모리 {info['memory'] / 2**30:.0f}GB, macOS {info['macos']}")
    for core, value in zip(info["cores"], sample["cores"]):
        print(f"  {core['name']:<6} {percent(value['use']):>5}  {show(value['mhz'], ' MHz')}"
              f" (최대 {show(value['max'], ' MHz')})")
    print(f"  GPU    {percent(sample['gpu']['use']):>5}  {show(sample['gpu']['mhz'], ' MHz')}")
    for name, key in (("CPU", "cpu"), ("GPU", "gpu"), ("NPU", "npu")):
        print(f"  {name} 전력  {show(sample['watts'][key], ' W')}")
    print(f"  발열 압박  {show(sample['thermal'])}")
    memory, battery = sample["memory"], sample["battery"]
    names = (("앱", "app"), ("고정", "wired"), ("압축", "compressed"), ("캐시", "cache"), ("비어 있음", "free"))
    print("  메모리  " + (", ".join(f"{name} {memory[key] / 2**30:.1f}GB" for name, key in names)
                      if memory else "읽지 못함"))
    if battery is None:
        print("  배터리  없음")
    else:
        print(f"  배터리  {show(battery['percent'], '%')}, 소모 {show(battery['watts'], ' W')}(음수면 충전),"
              f" 한 시간에 {show(battery['rate'], '%')}")
    monitor.stop()


def main():
    parser = argparse.ArgumentParser(description="Mac의 코어별 CPU, GPU, NPU, 메모리, 배터리 모니터")
    parser.add_argument("--basic", action="store_true", help="암호 없이 실행 (클럭과 전력 제외)")
    parser.add_argument("--check", action="store_true", help="한 번만 재서 터미널에 출력")
    parser.add_argument("--port", type=int, default=8765, help="웹 주소의 번호 (기본 8765)")
    parser.add_argument("--no-browser", action="store_true", help="브라우저를 열지 않음")
    options = parser.parse_args()
    if sys.platform != "darwin":
        sys.exit("macOS에서만 실행됩니다.")

    precise = not options.basic and ask_password()
    print("장치 정보를 읽는 중입니다." if precise else "클럭과 전력 없이 시작합니다.")
    monitor = Monitor(precise)
    if options.check:
        return print_check(monitor)

    server = open_server(monitor, options.port)
    threading.Thread(target=monitor.run_forever, daemon=True).start()
    address = f"http://127.0.0.1:{server.server_port}"
    print(f"\n화면 주소: {address}\n끝내려면 이 창에서 Ctrl+C를 누르세요.")
    if not options.no_browser:
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n끝냈습니다.")
    finally:
        monitor.stop()


if __name__ == "__main__":
    main()
