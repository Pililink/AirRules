const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const jsonYaml = {
  safeLoad(source) {
    return JSON.parse(source);
  },
  dump(value) {
    return JSON.stringify(value);
  },
};

function runFileScript(relativePath, { content, files, arguments: args, options }) {
  const context = {
    $arguments: args || {},
    $files: files || [],
    ProxyUtils: { yaml: jsonYaml },
  };
  if (content !== undefined) context.$content = content;
  if (options !== undefined) context.$options = options;

  const script = fs.readFileSync(path.join(root, relativePath), "utf8");
  vm.runInNewContext(script, context, { filename: relativePath });
  return context.$content;
}

function clashTemplate() {
  return {
    "proxy-providers": {
      "机场1": { url: "" },
      "A机场": { url: "" },
      "B机场": { url: "" },
      "C机场": { url: "" },
    },
    proxies: [],
    "proxy-groups": [
      { name: "🏠 家庭网络", type: "select", proxies: ["DIRECT"] },
    ],
  };
}

const original = JSON.stringify(clashTemplate());
const duplicatedFiles = [original, original];
const duplicatedContent = duplicatedFiles.join("\n");
const fillArgs = {
  a: "https://sub.example.com/token/download/Qcloud?target=ClashMeta",
  b: "https://airport.example/subscription?token=b",
  c: "https://sub.example.com/token/download/collection/private%20group?target=ClashMeta&udp=true",
  sub: "https://sub.example.com/token/download/base?target=ClashMeta",
};
const tailscaleArgs = {
  ts: "1",
  ts_accept_routes: "true",
  ts_dialer_proxy: "DIRECT",
  ts_ephemeral: "false",
  ts_group: "🏠 家庭网络",
  ts_hostname: "mihomo",
  ts_name: "🏠 Tailscale",
  ts_state_dir: "./tailscale",
  ts_udp: "true",
};

const filledFromFiles = JSON.parse(
  runFileScript("clash/config/sub-store-fill-clash-providers.js", {
    files: [original],
    arguments: fillArgs,
  }),
);
assert.equal(
  filledFromFiles["proxy-providers"]["A机场"].url,
  "https://sub.example.com/token/download/Qcloud?target=ClashMeta",
);
assert.equal(
  filledFromFiles["proxy-providers"]["B机场"].url,
  "https://airport.example/subscription?token=b",
);
assert.equal(
  filledFromFiles["proxy-providers"]["C机场"].url,
  "https://sub.example.com/token/download/collection/private%20group?target=ClashMeta&udp=true",
);
assert.equal(
  filledFromFiles["proxy-providers"]["机场1"].url,
  "https://sub.example.com/token/download/base?target=ClashMeta",
);
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-clash-providers.js", {
    files: [original],
    arguments: { a: "Qcloud" },
  }),
  /Invalid URL for proxy-provider A机场/,
);

// Sub-Store 会把多个来源拼接到初始 $content；完整模板重复时不能直接解析该字符串。
const filled = runFileScript("clash/config/sub-store-fill-clash-providers.js", {
  content: duplicatedContent,
  files: duplicatedFiles,
  arguments: fillArgs,
});
const chained = JSON.parse(
  runFileScript("clash/config/sub-store-add-tailscale-proxy.js", {
    content: filled,
    files: duplicatedFiles,
    arguments: tailscaleArgs,
  }),
);

assert.equal(
  chained["proxy-providers"]["A机场"].url,
  "https://sub.example.com/token/download/Qcloud?target=ClashMeta",
);
assert.equal(
  chained["proxy-providers"]["C机场"].url,
  "https://sub.example.com/token/download/collection/private%20group?target=ClashMeta&udp=true",
);
assert.equal(chained.proxies[0].name, "🏠 Tailscale");
assert.deepEqual(
  Array.from(chained["proxy-groups"][0].proxies),
  ["🏠 Tailscale", "DIRECT"],
);

const tailscaleFirst = runFileScript(
  "clash/config/sub-store-add-tailscale-proxy.js",
  {
    content: original,
    files: [original],
    arguments: tailscaleArgs,
  },
);
const reverseChained = JSON.parse(
  runFileScript("clash/config/sub-store-fill-clash-providers.js", {
    content: tailscaleFirst,
    files: [original],
    arguments: fillArgs,
  }),
);
assert.equal(reverseChained.proxies[0].name, "🏠 Tailscale");
assert.equal(
  reverseChained["proxy-providers"]["A机场"].url,
  "https://sub.example.com/token/download/Qcloud?target=ClashMeta",
);

const directFilled = JSON.parse(
  runFileScript("clash/config/sub-store-fill-free-clash-provider.js", {
    content: tailscaleFirst,
    files: [original],
    arguments: { a: "https://airport.example/subscription" },
  }),
);
assert.equal(directFilled.proxies[0].name, "🏠 Tailscale");
assert.equal(
  directFilled["proxy-providers"]["A机场"].url,
  "https://airport.example/subscription",
);

const ruleGroupTemplate = JSON.stringify({
  "proxy-providers": { "A机场": { url: "" } },
  "proxy-groups": [
    { name: "🚀 节点选择", type: "select", proxies: ["A机场常用", "🎯 全球直连"] },
    { name: "🐟 漏网之鱼", type: "select", proxies: ["🚀 节点选择", "🎯 全球直连"] },
  ],
  "rule-providers": { proxy: { type: "http" } },
  rules: ["RULE-SET,cn,🇨🇳 直连域名", "RULE-SET,proxy,🪜 代理域名", "MATCH,🐟 漏网之鱼"],
});
const twitchYaml = "https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Clash/Twitch/Twitch_No_Resolve.yaml";
const twitchMrs = "https://example.com/geosite/twitch.mrs";
const ruleGroupFilled = runFileScript("clash/config/sub-store-fill-clash-providers.js", {
  files: [ruleGroupTemplate],
  arguments: { a: fillArgs.a },
});
const ruleGroup = JSON.parse(
  runFileScript("clash/config/sub-store-add-rule-group.js", {
    content: ruleGroupFilled,
    files: [ruleGroupTemplate],
    arguments: {
      name: encodeURIComponent("📺 Twitch"),
      url: `${encodeURIComponent(twitchYaml)}|${encodeURIComponent(twitchMrs)}`,
    },
  }),
);
// 前序脚本已改写 $content 时继续处理该结果。
assert.equal(
  ruleGroup["proxy-providers"]["A机场"].url,
  "https://sub.example.com/token/download/Qcloud?target=ClashMeta",
);
const twitchGroups = JSON.parse(
  runFileScript("clash/config/sub-store-add-rule-group.js", {
    files: [ruleGroupTemplate],
    arguments: {
      name: "📺 Twitch",
      url: encodeURIComponent(`${twitchYaml}|${twitchMrs}`),
    },
  }),
);
assert.deepEqual(
  twitchGroups["proxy-groups"].map((item) => item.name),
  ["🚀 节点选择", "📺 Twitch", "🐟 漏网之鱼"],
);
assert.deepEqual(Array.from(twitchGroups["proxy-groups"][1].proxies), ["A机场常用", "🎯 全球直连"]);
assert.deepEqual(twitchGroups.rules, [
  "RULE-SET,cn,🇨🇳 直连域名",
  "RULE-SET,rg-twitch-1,📺 Twitch",
  "RULE-SET,rg-twitch-2,📺 Twitch",
  "RULE-SET,proxy,🪜 代理域名",
  "MATCH,🐟 漏网之鱼",
]);
assert.deepEqual(twitchGroups["rule-providers"]["rg-twitch-1"], {
  type: "http",
  behavior: "classical",
  format: "yaml",
  path: "./rule_provider/rg-twitch-1.yaml",
  url: twitchYaml,
  interval: 86400,
});
assert.equal(twitchGroups["rule-providers"]["rg-twitch-2"].format, "mrs");
assert.equal(twitchGroups["rule-providers"]["rg-twitch-2"].behavior, "domain");
// 同一文件上多次挂载：后一个脚本在前一个结果上继续追加，provider 名冲突时自动加序号。
const firstGroup = runFileScript("clash/config/sub-store-add-rule-group.js", {
  files: [ruleGroupTemplate],
  arguments: { name: "📺 Twitch", url: twitchYaml },
});
const secondGroup = runFileScript("clash/config/sub-store-add-rule-group.js", {
  content: firstGroup,
  files: [ruleGroupTemplate],
  arguments: { name: "Twitch 备用", url: twitchMrs },
});
const thirdGroup = JSON.parse(
  runFileScript("clash/config/sub-store-add-rule-group.js", {
    content: secondGroup,
    files: [ruleGroupTemplate],
    arguments: { name: "🎵 Spotify", url: "https://example.com/spotify.list" },
  }),
);
assert.deepEqual(
  thirdGroup["proxy-groups"].map((item) => item.name),
  ["🚀 节点选择", "📺 Twitch", "Twitch 备用", "🎵 Spotify", "🐟 漏网之鱼"],
);
assert.deepEqual(thirdGroup.rules, [
  "RULE-SET,cn,🇨🇳 直连域名",
  "RULE-SET,rg-twitch,📺 Twitch",
  "RULE-SET,rg-twitch-2,Twitch 备用",
  "RULE-SET,rg-spotify,🎵 Spotify",
  "RULE-SET,proxy,🪜 代理域名",
  "MATCH,🐟 漏网之鱼",
]);
assert.equal(thirdGroup["rule-providers"]["rg-twitch-2"].url, twitchMrs);
assert.equal(thirdGroup["rule-providers"]["rg-spotify"].format, "text");
// 后挂的分组可以复制先挂的自定义分组。
const likeCustom = JSON.parse(
  runFileScript("clash/config/sub-store-add-rule-group.js", {
    content: JSON.stringify(thirdGroup),
    files: [ruleGroupTemplate],
    arguments: { name: "📺 直播合集", url: twitchYaml, like: "📺 Twitch" },
  }),
);
assert.deepEqual(
  Array.from(likeCustom["proxy-groups"].find((item) => item.name === "📺 直播合集").proxies),
  ["A机场常用", "🎯 全球直连"],
);
assert.throws(
  () => runFileScript("clash/config/sub-store-add-rule-group.js", {
    content: firstGroup,
    files: [ruleGroupTemplate],
    arguments: { name: "📺 Twitch", url: twitchYaml },
  }),
  /Proxy-group already exists: 📺 Twitch/,
);
const singleSource = JSON.parse(
  runFileScript("clash/config/sub-store-add-rule-group.js", {
    files: [ruleGroupTemplate],
    arguments: { name: "📺 直播", url: twitchYaml, like: "🐟 漏网之鱼" },
  }),
);
const liveKey = Object.keys(singleSource["rule-providers"]).find((key) => key.startsWith("rg-"));
assert.match(liveKey, /^rg-[0-9a-z]+$/);
assert.deepEqual(Array.from(singleSource["proxy-groups"][1].proxies), ["🚀 节点选择", "🎯 全球直连"]);
assert.throws(
  () => runFileScript("clash/config/sub-store-add-rule-group.js", {
    files: [ruleGroupTemplate],
    arguments: { name: "🚀 节点选择", url: twitchYaml },
  }),
  /Proxy-group already exists/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-add-rule-group.js", {
    files: [ruleGroupTemplate],
    arguments: { name: "📺 Twitch", url: "Twitch" },
  }),
  /Invalid rule source URL/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-add-rule-group.js", {
    files: [ruleGroupTemplate],
    arguments: { name: "📺 Twitch", url: twitchYaml, like: "不存在" },
  }),
  /Missing proxy-group to copy from/,
);

function baseQueryTemplate() {
  return JSON.stringify({
    "proxy-providers": {
      "机场1": {
        type: "http",
        url: "",
        path: "./proxy_provider/air1.yaml",
        interval: 21600,
        "health-check": { enable: true, interval: 600 },
      },
      "AI出口": {
        type: "http",
        url: "",
        path: "./proxy_provider/air1-ai.yaml",
        interval: 3600,
        override: { "dialer-proxy": "🔗 AI前置节点" },
      },
    },
    "proxy-groups": [
      { name: "🚀 节点选择", type: "select", proxies: ["🇭🇰 香港节点", "🇺🇸 美国节点", "🛫 AI出口节点", "🎯 全球直连"] },
      { name: "🤖 人工智能", type: "select", proxies: ["🛫 AI出口节点", "🇺🇸 美国节点", "🇭🇰 香港节点"] },
      { name: "🧠 Claude", type: "select", proxies: ["🛫 AI出口节点", "🇺🇸 美国节点", "🇭🇰 香港节点"] },
      { name: "🛫 AI出口节点", type: "fallback", use: ["AI出口"] },
      { name: "🔗 AI前置节点", type: "select", proxies: ["🇺🇸 美国节点", "🎯 全球直连"] },
      { name: "🏠 家庭网络", type: "select", proxies: ["DIRECT"] },
      { name: "🇭🇰 香港节点", type: "fallback", use: ["机场1"], filter: "香港|HK" },
      { name: "🇺🇸 美国节点", type: "fallback", use: ["机场1"], filter: "美国|US" },
    ],
  });
}

// 1. 单订阅：通过请求 URL query 传入，不加前缀，且保留已编码路径中的 %20。
const baseSingle = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: {
          sub: "https://sub.example.com/token/download/collection/my%20group?target=ClashMeta",
        },
      },
    },
  }),
);
assert.deepEqual(Object.keys(baseSingle["proxy-providers"]), ["机场1"]);
assert.equal(
  baseSingle["proxy-providers"]["机场1"].url,
  "https://sub.example.com/token/download/collection/my%20group?target=ClashMeta",
);
assert.equal(baseSingle["proxy-providers"]["机场1"].path, "./proxy_provider/air1.yaml");
assert.equal(baseSingle["proxy-providers"]["机场1"].override, undefined);
assert.equal(
  baseSingle["proxy-groups"].some((item) => item.name === "🛫 AI出口节点" || item.name === "🔗 AI前置节点"),
  false,
);
assert.equal(
  baseSingle["proxy-groups"].some((item) => item.name === "🏠 家庭网络"),
  true,
);
assert.deepEqual(
  Array.from(baseSingle["proxy-groups"].find((item) => item.name === "🚀 节点选择").proxies),
  ["🇭🇰 香港节点", "🇺🇸 美国节点", "🎯 全球直连"],
);
assert.deepEqual(
  Array.from(baseSingle["proxy-groups"].find((item) => item.name === "🤖 人工智能").proxies),
  ["🇺🇸 美国节点", "🇭🇰 香港节点"],
);
assert.deepEqual(
  Array.from(baseSingle["proxy-groups"].find((item) => item.name === "🧠 Claude").proxies),
  ["🇺🇸 美国节点", "🇭🇰 香港节点"],
);
assert.deepEqual(
  Array.from(baseSingle["proxy-groups"].find((item) => item.name === "🇭🇰 香港节点").use),
  ["机场1"],
);

// 2. 多订阅：重复 ?sub=...（Express 数组）自动展开 proxy-providers、path、前缀与所有地区组 use；keep_ai=true 可保留空 AI出口。
const baseMultiArray = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: {
          sub: [
            "https://sub.example.com/token/download/a?target=ClashMeta",
            "https://sub.example.com/token/download/b?target=ClashMeta",
          ],
          keep_ai: "true",
        },
      },
    },
  }),
);
assert.deepEqual(Object.keys(baseMultiArray["proxy-providers"]), ["机场1", "机场2", "AI出口"]);
assert.equal(
  baseMultiArray["proxy-providers"]["机场1"].url,
  "https://sub.example.com/token/download/a?target=ClashMeta",
);
assert.equal(baseMultiArray["proxy-providers"]["机场1"].path, "./proxy_provider/air1.yaml");
assert.equal(baseMultiArray["proxy-providers"]["机场1"].override["additional-prefix"], "[机场1] ");
assert.equal(
  baseMultiArray["proxy-providers"]["机场2"].url,
  "https://sub.example.com/token/download/b?target=ClashMeta",
);
assert.equal(baseMultiArray["proxy-providers"]["机场2"].path, "./proxy_provider/air2.yaml");
assert.equal(baseMultiArray["proxy-providers"]["机场2"].override["additional-prefix"], "[机场2] ");
assert.deepEqual(
  Array.from(baseMultiArray["proxy-groups"].find((item) => item.name === "🇭🇰 香港节点").use),
  ["机场1", "机场2"],
);
assert.deepEqual(
  Array.from(baseMultiArray["proxy-groups"].find((item) => item.name === "🇺🇸 美国节点").use),
  ["机场1", "机场2"],
);
assert.deepEqual(
  Array.from(baseMultiArray["proxy-groups"].find((item) => item.name === "🛫 AI出口节点").use),
  ["AI出口"],
);

// 3. 多订阅：| 分隔 + 自定义 names + 可选 AI 出口与 dialer-proxy。
const basePipeAndAi = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: {
          sub: "https://airport-a.example/sub?k=1|https://airport-b.example/sub?k=2",
          names: "主机场|备用机场",
          ai: "https://sub.example.com/token/download/AI?target=ClashMeta",
          ai_dialer_proxy: "DIRECT",
        },
      },
    },
  }),
);
assert.deepEqual(Object.keys(basePipeAndAi["proxy-providers"]), ["主机场", "备用机场", "AI出口"]);
assert.equal(basePipeAndAi["proxy-providers"]["主机场"].override["additional-prefix"], "[主机场] ");
assert.equal(basePipeAndAi["proxy-providers"]["备用机场"].override["additional-prefix"], "[备用机场] ");
assert.equal(basePipeAndAi["proxy-providers"]["备用机场"].path, "./proxy_provider/air2.yaml");
assert.equal(
  basePipeAndAi["proxy-providers"]["AI出口"].url,
  "https://sub.example.com/token/download/AI?target=ClashMeta",
);
assert.equal(basePipeAndAi["proxy-providers"]["AI出口"].override["dialer-proxy"], "DIRECT");
assert.deepEqual(
  Array.from(basePipeAndAi["proxy-groups"].find((item) => item.name === "🇭🇰 香港节点").use),
  ["主机场", "备用机场"],
);

// 4. 编号参数 sub1/sub2/sub3 + prefix=false 关闭前缀。
const baseIndexed = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: {
          sub1: "https://a.example/1",
          sub2: "https://b.example/2",
          sub3: "https://c.example/3",
          prefix: "false",
        },
      },
    },
  }),
);
assert.deepEqual(Object.keys(baseIndexed["proxy-providers"]), ["机场1", "机场2", "机场3"]);
assert.equal(baseIndexed["proxy-providers"]["机场3"].path, "./proxy_provider/air3.yaml");
assert.equal(baseIndexed["proxy-providers"]["机场1"].override, undefined);
assert.equal(baseIndexed["proxy-providers"]["机场2"].override, undefined);

// 5. 非 Node 后端重复 query 键被覆盖时，从 _req.url 兜底提取全部 sub。
const baseRawUrlFallback = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        url: "/api/file/base?sub=https%3A%2F%2Fa.example%2Fs%3Fp%3D1&sub=https%3A%2F%2Fb.example%2Fs%3Fp%3D2",
        query: { sub: "https://b.example/s?p=2" },
      },
    },
  }),
);
assert.equal(baseRawUrlFallback["proxy-providers"]["机场1"].url, "https://a.example/s?p=1");
assert.equal(baseRawUrlFallback["proxy-providers"]["机场2"].url, "https://b.example/s?p=2");

// 6. 优先级：URL query 覆盖 $arguments 默认值；未传 query 时回退 $arguments；支持链式叠加 Tailscale。
const baseOverrideDefault = JSON.parse(
  runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    arguments: { sub: encodeURIComponent("https://default.example/sub") },
    options: { _req: { query: { sub: "https://override.example/sub" } } },
  }),
);
assert.deepEqual(Object.keys(baseOverrideDefault["proxy-providers"]), ["机场1"]);
assert.equal(baseOverrideDefault["proxy-providers"]["机场1"].url, "https://override.example/sub");

const baseFallbackArgs = runFileScript("clash/config/sub-store-fill-base-query.js", {
  files: [baseQueryTemplate()],
  arguments: { sub: encodeURIComponent("https://default.example/sub") },
});
const baseChainedTs = JSON.parse(
  runFileScript("clash/config/sub-store-add-tailscale-proxy.js", {
    content: baseFallbackArgs,
    files: [baseQueryTemplate()],
    arguments: tailscaleArgs,
  }),
);
assert.equal(baseChainedTs["proxy-providers"]["机场1"].url, "https://default.example/sub");
assert.equal(baseChainedTs.proxies[0].name, "🏠 Tailscale");

// 7. 异常校验。
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: { _req: { query: {} } },
  }),
  /Missing subscription URL/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: { _req: { query: { sub: "Qcloud" } } },
  }),
  /Invalid URL for subscription #1/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: { sub: ["https://a.example/1", "https://b.example/2"], names: "重复|重复" },
      },
    },
  }),
  /Duplicate provider name/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: { _req: { query: { sub: "https://a.example/1", names: "AI出口" } } },
  }),
  /Provider name conflicts with existing proxy-provider/,
);
assert.throws(
  () => runFileScript("clash/config/sub-store-fill-base-query.js", {
    files: [baseQueryTemplate()],
    options: {
      _req: {
        query: { sub: "https://a.example/1", ai_dialer_proxy: "不存在" },
      },
    },
  }),
  /Missing proxy-group for dialer-proxy/,
);

console.log("Sub-Store chained file script tests passed");
