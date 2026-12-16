import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./paths.mjs";
const empty = () => ({ activeId: null, profiles: [] });
const validId = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
function validateBaseUrl(input) {
  if (typeof input !== "string" || input.length > 2048) throw new Error("invalid_endpoint");
  const u = new URL(input);
  if (u.username || u.password || u.search || u.hash) throw new Error("invalid_endpoint");
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) throw new Error("https_required");
  return u.href.replace(/\/+$/, "");
}
class ProviderStore {
  constructor(dir = dataDir()) {
    this.dir = dir;
  }
  dir;
  key() {
    const file = path.join(this.dir, "provider-secrets.key");
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      fs.writeFileSync(file, crypto.randomBytes(32), { flag: "wx", mode: 384 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    const key = fs.readFileSync(file);
    if (key.length !== 32) throw new Error("invalid_secret_store");
    return key;
  }
  /** @returns {import('../../shared/providers.ts').ProviderSettings} */
  read() {
    const file = path.join(this.dir, "providers.enc.json");
    if (!fs.existsSync(file)) return empty();
    const { iv, tag, content } = JSON.parse(fs.readFileSync(file, "utf8"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key(), Buffer.from(iv, "hex"));
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(content, "hex")), decipher.final()]).toString("utf8"));
  }
  write(settings) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key(), iv);
    const content = Buffer.concat([cipher.update(JSON.stringify(settings), "utf8"), cipher.final()]);
    const file = path.join(this.dir, "providers.enc.json");
    const tmp = `${file}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), content: content.toString("hex") }), { mode: 384 });
    fs.renameSync(tmp, file);
  }
  publicSettings() {
    const s = this.read();
    return { activeId: s.activeId, chatMode: s.chatMode ?? "native", profiles: s.profiles.map((p) => ({ ...p, keys: p.keys.map(({ id, name, exhausted }) => ({ id, name, exhausted, configured: true })) })) };
  }
  update(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("invalid_profile");
    const r = raw;
    const settings = this.read();
    if (r.action === "select") {
      if (r.id !== null && !settings.profiles.some((p) => p.id === r.id)) throw new Error("unknown_profile");
      settings.activeId = r.id;
      settings.chatMode = r.id === null ? "native" : "api";
    } else if (r.action === "delete") {
      settings.profiles = settings.profiles.filter((p) => p.id !== r.id);
      if (settings.activeId === r.id) { settings.activeId = null; settings.chatMode = "native"; }
    } else if (r.action === "reset") {
      const profile = settings.profiles.find((p) => p.id === r.id);
      if (!profile) throw new Error("unknown_profile");
      for (const key of profile.keys) key.exhausted = false;
    } else if (r.action === "save") {
      const p = r.profile;
      if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("invalid_profile");
      const old = settings.profiles.find((s) => s.id === p.id);
      const str = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[\p{Cc}]/u.test(v);
      if (!str(p.name, 80) || !str(p.model, 128) || !["openai", "gemini", "anthropic"].includes(p.kind)) throw new Error("invalid_profile");
      if (!Array.isArray(p.keys) || !p.keys.length || p.keys.length > 20) throw new Error("invalid_keys");
      const ids = /* @__PURE__ */ new Set();
      const keys = p.keys.map((k) => {
        if (!k || typeof k !== "object" || !str(k.name, 80)) throw new Error("invalid_key");
        const previous = old?.keys.find((v) => v.id === k.id);
        const secret = k.secret === "" || k.secret === void 0 ? previous?.secret : k.secret;
        if (!str(secret, 4096)) throw new Error("invalid_key");
        const id = previous?.id ?? crypto.randomUUID();
        if (ids.has(id)) throw new Error("duplicate_key");
        ids.add(id);
        return { id, name: k.name.trim(), secret, exhausted: previous && previous.secret === secret ? previous.exhausted : false };
      });
      const profile = { id: old?.id ?? crypto.randomUUID(), name: p.name.trim(), model: p.model.trim(), kind: p.kind, baseUrl: validateBaseUrl(p.baseUrl), keys };
      if (p.id !== void 0 && (!validId(p.id) || !old)) throw new Error("unknown_profile");
      if (old) settings.profiles = settings.profiles.map((s) => s.id === old.id ? profile : s);
      else {
        if (settings.profiles.length >= 20) throw new Error("too_many_profiles");
        settings.profiles.push(profile);
      }
    } else throw new Error("invalid_action");
    this.write(settings);
  }
  exhaust(profileId, keyId, secret) {
    const s = this.read();
    const key = s.profiles.find((p) => p.id === profileId)?.keys.find((k) => k.id === keyId && k.secret === secret);
    if (key) {
      key.exhausted = true;
      this.write(s);
    }
  }
}
export {
  ProviderStore,
  validateBaseUrl
};
