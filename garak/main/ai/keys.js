// API 키 보관. macOS 키체인으로 암호화해 이 컴퓨터에만 둔다. 화면 쪽에는 키를 돌려주지 않는다.

const { safeStorage } = require('electron'), fs = require('node:fs/promises'), path = require('node:path');

class Keys {
  constructor(dir) { this.file = path.join(dir, 'keys.json'); this.mem = {}; }
  async all() { if (this.box) return this.box; try { this.box = JSON.parse(await fs.readFile(this.file, 'utf8')); } catch { this.box = {}; } return this.box; }
  /** 임시 파일에 다 쓴 뒤 바꿔 놓는다. 두 키를 잇달아 저장해도 서로 덮지 않게 차례로 한다 */
  save() {
    return this.busy = (this.busy || Promise.resolve()).catch(() => {}).then(async () => {
      const t = this.file + '.tmp'; await fs.mkdir(path.dirname(t), { recursive: true, mode: 0o700 }); await fs.rm(t, { force: true });
      await fs.writeFile(t, JSON.stringify(this.box), { mode: 0o600 }); await fs.rename(t, this.file);
    });
  }
  async get(who) { if (this.mem[who]) return this.mem[who]; const b = await this.all(); if (!b[who]) return null; try { return this.mem[who] = safeStorage.decryptString(Buffer.from(b[who], 'base64')); } catch { return null; } }
  /** kept가 false면 이번 실행 동안만 기억한다(암호화할 수 없는 환경) */
  async set(who, key) {
    key = String(key || '').trim(); if (!/^[\x21-\x7e]{16,400}$/.test(key)) throw new Error('키 모양이 아닙니다. 빈칸 없이 전체를 붙여 넣으세요.');
    this.mem[who] = key; if (!safeStorage.isEncryptionAvailable()) return { kept: false };
    const b = await this.all(); b[who] = safeStorage.encryptString(key).toString('base64'); await this.save(); return { kept: true };
  }
  async drop(who) { delete this.mem[who]; const b = await this.all(); if (who in b) { delete b[who]; await this.save(); } }
  /**
   * 키가 있는지만 알려 준다. 아직 풀지 않은 키는 여기서 풀지 않는다. 새 판을 설치하면 맥은 가락을 처음 보는 앱으로 여겨,
   * 키를 푸는 순간 암호를 묻고 답할 때까지 앱을 멈춰 세운다. 그 창은 키를 정말 쓸 때 한 번만 뜨게 한다
   */
  async hint(who) { const k = this.mem[who]; return k ? '…' + k.slice(-4) : (await this.all())[who] ? '저장됨' : null; }
}
module.exports = { Keys };
