// Clash/Mihomo Sub-Store 文件脚本：从请求 URL 参数动态填充 base 模板订阅地址。
// 支持单订阅或多订阅聚合（自动克隆 proxy-providers 并合并到所有地区组的 use 中）。
//
// 参数优先级：请求 URL query ($options._req.query) > $options > 脚本片段参数 ($arguments)
// 常用参数（URL 均需先做 encodeURIComponent）：
// - sub / subs / sub1, sub2, ... : 机场订阅完整 HTTP(S) URL；多个可用重复 ?sub=u1&sub=u2、| 分隔 ?sub=u1|u2 或 ?sub1=u1&sub2=u2
// - names / name1, name2, ...    : 可选，自定义各订阅 provider 名称（同时作为节点前缀），多个用 | 分隔或重复传参
// - prefix / add_prefix          : 可选，是否添加 Mihomo additional-prefix 防重名；多订阅默认 true，单订阅默认 false
// - provider                     : 可选，模板基础 provider 名，默认 "机场1"
// - ai / ai_url                  : 可选，自建 AI 出口订阅完整 HTTP(S) URL；未传入时自动移除模板中空的 AI出口 与相关策略组
// - ai_dialer_proxy              : 可选，改写 AI 出口链式前置（模板内策略组名或 DIRECT）
// - ai_provider                  : 可选，AI 出口 provider 名，默认 "AI出口"
// - keep_ai                      : 可选，未传 ai 时是否仍保留空的 AI出口 与相关策略组，默认 false
//
// 注意：不要把订阅参数命名为 url（Sub-Store /api/file 保留 url 用于覆盖模板文件地址，/share/file 会直接拦截返回 400）。
const args = typeof $arguments !== "undefined" && $arguments ? $arguments : {};
const options = typeof $options !== "undefined" && $options ? $options : {};
const reqQuery = options._req && options._req.query && typeof options._req.query === "object"
  ? options._req.query
  : {};
const reqUrl = options._req && typeof options._req.url === "string" ? options._req.url : "";

const files = typeof $files !== "undefined" && Array.isArray($files) ? $files : [];
const initialContent = files.filter((item) => item != null && item !== "").join("\n");
const currentContent = typeof $content !== "undefined" ? $content : null;
// 初次执行时 $content 可能是多个完整文件的拼接结果，应只读取第一个模板；
// 前序脚本修改 $content 后则继续处理该结果，保留已写入的内容。
const source = currentContent != null && currentContent !== initialContent
  ? currentContent
  : (files[0] ?? currentContent ?? "");
const yaml = ProxyUtils.yaml.safeLoad(source) || {};

function safeDecode(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

// Express req.query 已对参数值解码过一次；避免对已解码 URL 再次解码破坏其中的 %20 等转义序列。
function normalizeHttpUrl(value, label) {
  let text = String(value ?? "").trim();
  if (/^https?%3a%2f%2f/i.test(text)) {
    text = safeDecode(text);
  }
  if (!/^https?:\/\/[^\s|]+$/i.test(text)) {
    throw new Error(`Invalid URL for ${label}. Pass a complete HTTP(S) URL.`);
  }
  return text;
}

function normalizeText(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return /%[0-9A-Fa-f]{2}/.test(text) ? safeDecode(text) : text;
}

function parseRawQueryValues(rawUrl, key) {
  if (!rawUrl) return [];
  const qIndex = rawUrl.indexOf("?");
  if (qIndex === -1) return [];
  const hashIndex = rawUrl.indexOf("#", qIndex);
  const queryString = hashIndex === -1
    ? rawUrl.slice(qIndex + 1)
    : rawUrl.slice(qIndex + 1, hashIndex);
  if (!queryString) return [];

  const values = [];
  for (const part of queryString.split("&")) {
    if (!part) continue;
    const eqIndex = part.indexOf("=");
    const rawKey = eqIndex === -1 ? part : part.slice(0, eqIndex);
    if (safeDecode(rawKey) !== key) continue;
    const rawVal = eqIndex === -1 ? "" : part.slice(eqIndex + 1);
    values.push(safeDecode(rawVal));
  }
  return values;
}

function getSourceEntries(sourceObj, isReqQuery, key) {
  if (!sourceObj || !Object.prototype.hasOwnProperty.call(sourceObj, key)) {
    return [];
  }
  const raw = sourceObj[key];
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? "").trim()).filter(Boolean);
  }
  if (isReqQuery && reqUrl) {
    const rawValues = parseRawQueryValues(reqUrl, key).filter(Boolean);
    if (rawValues.length > 1) return rawValues;
  }
  const text = String(raw).trim();
  return text ? [text] : [];
}

function getIndexedKeys(sourceObj, prefix) {
  if (!sourceObj) return [];
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  return Object.keys(sourceObj)
    .map((key) => {
      const match = key.match(pattern);
      return match ? { key, index: Number(match[1]) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.key);
}

const topOptions = {};
for (const key of Object.keys(options)) {
  if (key === "_req" || key === "_res") continue;
  topOptions[key] = options[key];
}

const paramSources = [
  { obj: reqQuery, isReqQuery: true },
  { obj: topOptions, isReqQuery: false },
  { obj: args, isReqQuery: false },
];

function getSingleParam(...names) {
  for (const { obj, isReqQuery } of paramSources) {
    for (const name of names) {
      const values = getSourceEntries(obj, isReqQuery, name);
      if (values.length) return values[values.length - 1];
    }
  }
  return "";
}

function getListParams(primaryNames, indexedPrefix, splitPipe = true) {
  for (const { obj, isReqQuery } of paramSources) {
    const collected = [];
    for (const name of primaryNames) {
      for (const item of getSourceEntries(obj, isReqQuery, name)) {
        if (splitPipe) {
          for (const piece of item.split("|")) {
            const trimmed = piece.trim();
            if (trimmed) collected.push(trimmed);
          }
        } else {
          collected.push(item);
        }
      }
    }
    for (const key of getIndexedKeys(obj, indexedPrefix)) {
      for (const item of getSourceEntries(obj, isReqQuery, key)) {
        collected.push(item);
      }
    }
    if (collected.length) return collected;
  }
  return [];
}

function parseBoolParam(value, fallback) {
  const text = normalizeText(value).toLowerCase();
  if (!text) return fallback;
  if (["1", "true", "yes", "on"].includes(text)) return true;
  if (["0", "false", "no", "off"].includes(text)) return false;
  throw new Error(`Invalid boolean argument: ${value}`);
}

function defaultProviderName(baseName, index) {
  if (index === 0) return baseName;
  if (/\d+$/.test(baseName)) {
    return baseName.replace(/\d+$/, String(index + 1));
  }
  return `${baseName}${index + 1}`;
}

function deriveProviderPath(basePath, index) {
  const pathText = String(basePath || `./proxy_provider/air${index + 1}.yaml`);
  if (index === 0) return pathText;
  if (/(\d+)(\.[^./\\]+)$/.test(pathText)) {
    return pathText.replace(/(\d+)(\.[^./\\]+)$/, `${index + 1}$2`);
  }
  if (/(\.[^./\\]+)$/.test(pathText)) {
    return pathText.replace(/(\.[^./\\]+)$/, `-${index + 1}$1`);
  }
  return `${pathText}-${index + 1}`;
}

const baseProviderName = normalizeText(getSingleParam("provider")) || "机场1";
const rawSubUrls = getListParams(["sub", "subs"], "sub", true);
if (!rawSubUrls.length) {
  throw new Error(
    "Missing subscription URL. Pass ?sub=<encoded_url> (multiple via ?sub=u1&sub=u2, ?sub=u1|u2, or ?sub1=u1&sub2=u2).",
  );
}

const subUrls = rawSubUrls.map((rawUrl, index) =>
  normalizeHttpUrl(rawUrl, `subscription #${index + 1}`),
);

const providers = yaml["proxy-providers"];
if (!providers || !providers[baseProviderName]) {
  throw new Error(`Missing proxy-provider: ${baseProviderName}`);
}

const rawNames = getListParams(["names", "name"], "name", true).map(normalizeText);
const providerNames = subUrls.map((_, index) => {
  const custom = rawNames[index];
  return custom || defaultProviderName(baseProviderName, index);
});

const seenNames = new Set();
for (const name of providerNames) {
  if (seenNames.has(name)) {
    throw new Error(`Duplicate provider name: ${name}`);
  }
  if (name !== baseProviderName && Object.prototype.hasOwnProperty.call(providers, name)) {
    throw new Error(`Provider name conflicts with existing proxy-provider: ${name}`);
  }
  seenNames.add(name);
}

const addPrefix = parseBoolParam(
  getSingleParam("prefix", "add_prefix", "add-prefix"),
  subUrls.length > 1,
);

const baseProviderTemplate = providers[baseProviderName];
const rebuiltProviders = {};
for (const [key, value] of Object.entries(providers)) {
  if (key !== baseProviderName) {
    rebuiltProviders[key] = value;
    continue;
  }
  subUrls.forEach((url, index) => {
    const name = providerNames[index];
    const cloned = JSON.parse(JSON.stringify(baseProviderTemplate));
    cloned.url = url;
    cloned.path = deriveProviderPath(baseProviderTemplate.path, index);
    if (addPrefix) {
      cloned.override = {
        ...(cloned.override || {}),
        "additional-prefix": `[${name}] `,
      };
    }
    rebuiltProviders[name] = cloned;
  });
}
yaml["proxy-providers"] = rebuiltProviders;

// 将所有引用原基础 provider 的策略组扩展为引用合并后的全部 provider。
if (Array.isArray(yaml["proxy-groups"])) {
  for (const group of yaml["proxy-groups"]) {
    if (!Array.isArray(group?.use) || !group.use.includes(baseProviderName)) continue;
    const expanded = [];
    for (const item of group.use) {
      if (item === baseProviderName) {
        for (const name of providerNames) {
          if (!expanded.includes(name)) expanded.push(name);
        }
      } else if (!expanded.includes(item)) {
        expanded.push(item);
      }
    }
    group.use = expanded;
  }
}

// 可选：同步支持通过 URL 参数填充自建 AI 出口与链式前置；
// 未传入 ai 且模板中 AI 出口为空时，默认自动移除 AI出口 provider 与 🛫 AI出口节点 / 🔗 AI前置节点，
// 使 🤖 人工智能 / 🧠 Claude 自动以 🇺🇸 美国节点 为首位，避免落入空的 COMPATIBLE 组。
const aiRaw = getSingleParam("ai", "ai_url");
const aiDialerProxy = normalizeText(getSingleParam("ai_dialer_proxy", "dialer-proxy"));
const aiProviderName = normalizeText(getSingleParam("ai_provider")) || "AI出口";
const keepAi = parseBoolParam(getSingleParam("keep_ai", "keep-ai"), false);
const existingAiProvider = yaml["proxy-providers"]?.[aiProviderName];
const hasExistingAiUrl = Boolean(String(existingAiProvider?.url || "").trim());

if (aiRaw || aiDialerProxy) {
  if (!existingAiProvider) {
    throw new Error(`Missing proxy-provider: ${aiProviderName}`);
  }
  if (aiRaw) {
    existingAiProvider.url = normalizeHttpUrl(aiRaw, `proxy-provider ${aiProviderName}`);
  }
  if (aiDialerProxy) {
    const exists = aiDialerProxy === "DIRECT"
      || (yaml["proxy-groups"] || []).some((item) => item?.name === aiDialerProxy);
    if (!exists) {
      throw new Error(`Missing proxy-group for dialer-proxy: ${aiDialerProxy}`);
    }
    existingAiProvider.override = {
      ...(existingAiProvider.override || {}),
      "dialer-proxy": aiDialerProxy,
    };
  }
} else if (!keepAi && existingAiProvider && !hasExistingAiUrl) {
  const removedGroups = new Set(["🛫 AI出口节点", "🔗 AI前置节点"]);
  const providerDialer = existingAiProvider.override?.["dialer-proxy"];
  if (providerDialer && providerDialer !== "DIRECT") {
    removedGroups.add(providerDialer);
  }
  delete yaml["proxy-providers"][aiProviderName];

  if (Array.isArray(yaml["proxy-groups"])) {
    for (const group of yaml["proxy-groups"]) {
      if (Array.isArray(group?.use) && group.use.includes(aiProviderName)) {
        group.use = group.use.filter((item) => item !== aiProviderName);
        if (
          !group.use.length
          && (!Array.isArray(group.proxies) || !group.proxies.length)
          && group.name
        ) {
          removedGroups.add(group.name);
        }
      }
    }
    yaml["proxy-groups"] = yaml["proxy-groups"].filter(
      (group) => !removedGroups.has(group?.name),
    );
    for (const group of yaml["proxy-groups"]) {
      if (Array.isArray(group?.proxies)) {
        group.proxies = group.proxies.filter((item) => !removedGroups.has(item));
      }
    }
  }
}

$content = ProxyUtils.yaml.dump(yaml);
