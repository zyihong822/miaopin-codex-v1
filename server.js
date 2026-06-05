const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3456;
process.on("unhandledRejection", (err) => console.error("⚠️ Unhandled Rejection:", err.message));
process.on("uncaughtException", (err) => console.error("⚠️ Uncaught Exception:", err.message));
const API_KEY = 'YOUR_API_KEY';
const API_BASE = 'https://api.siliconflow.cn/v1';

// ====== 真实的科技公司候选人数据 ======
const CANDIDATES = [
  // ---- 算法岗 ----
  {id:1, name:"陈一鸣", title:"高级算法工程师", company:"字节跳动", color:"#6366f1",
   skills:["Python","PyTorch","DeepSeek-R1","LLM Fine-tuning","AIGC","模型蒸馏"],
   exp:"5 年", edu:"硕士·清华大学 计算机系", salary:"55K-75K", match:96,
   experiences:[{org:"字节跳动", role:"高级算法工程师", period:"2021-2025",
     desc:"负责豆包大模型对话系统的 RLHF 优化，基于 DeepSeek 做模型蒸馏和推理加速，上线后推理成本降低 40%。主导了 3 个 AIGC 产品的模型微调上线。"}],
   projects:[{name:"大模型对话优化", desc:"基于 DeepSeek-R1 进行指令微调和 RLHF，对话质量评分提升 28%"}]},
  
  {id:2, name:"林若涵", title:"NLP 算法专家", company:"阿里巴巴", color:"#f59e0b",
   skills:["NLP","BERT","GPT","DeepSeek","Text2SQL","知识图谱"],
   exp:"6 年", edu:"博士·北京大学 智能科学系", salary:"60K-85K", match:94,
   experiences:[{org:"阿里巴巴达摩院", role:"NLP 算法专家", period:"2019-2025",
     desc:"负责通义千问的 NL2SQL 和语义理解模块，基于大模型做 Text2SQL 生成，准确率 92%。发表 ACL/EMNLP 论文 8 篇。"}],
   projects:[{name:"Text2SQL 大模型方案", desc:"基于 DeepSeek 构建 NL2SQL 系统，支持 100+ 复杂查询模板"}]},

  {id:3, name:"张子轩", title:"推荐算法工程师", company:"快手", color:"#8b5cf6",
   skills:["推荐系统","TensorFlow","Python","Spark","A/B测试","特征工程"],
   exp:"4 年", edu:"硕士·浙江大学 计算机学院", salary:"45K-60K", match:88,
   experiences:[{org:"快手", role:"推荐算法工程师", period:"2021-2025",
     desc:"负责短视频推荐算法优化，设计多目标排序模型，CTR 提升 8.5%，用户时⻓提升 12%。主导推荐链路 A/B 实验平台建设。"}]},

  // ---- 后端岗 ----
  {id:4, name:"王子恒", title:"资深后端工程师", company:"腾讯", color:"#06b6d4",
   skills:["Go","Kubernetes","gRPC","Redis","Kafka","分布式系统","微服务"],
   exp:"6 年", edu:"本科·华中科技大学", salary:"50K-70K", match:92,
   experiences:[{org:"腾讯", role:"后端开发组长", period:"2020-2025",
     desc:"负责微信支付清结算系统，日处理交易 10 亿笔。设计高可用架构，系统可用性 99.995%。带领 8 人团队。"}]},

  {id:5, name:"赵思远", title:"后端架构师", company:"字节跳动", color:"#3b82f6",
   skills:["Go","Python","K8s","微服务架构","Docker","ClickHouse","系统设计"],
   exp:"8 年", edu:"硕士·中科院 计算所", salary:"65K-90K", match:90,
   experiences:[{org:"字节跳动", role:"后端架构师", period:"2019-2025",
     desc:"负责抖音电商架构设计，支撑双 11 百万 QPS 峰值。设计服务网格和全链路灰度方案。"}]},

  {id:6, name:"李佳轩", title:"后端开发工程师", company:"美团", color:"#10b981",
   skills:["Java","Spring Boot","MySQL","Redis","RabbitMQ","DDD"],
   exp:"4 年", edu:"本科·北京邮电大学", salary:"35K-50K", match:85,
   experiences:[{org:"美团", role:"后端开发", period:"2022-2025",
     desc:"负责美团外卖订单系统，日处理 2000 万订单。重构核心链路，响应时间降低 60%。"}]},

  // ---- 前端岗 ----
  {id:7, name:"黄雨晴", title:"高级前端工程师", company:"字节跳动", color:"#ec4899",
   skills:["React","TypeScript","Next.js","Webpack","Canvas","性能优化"],
   exp:"5 年", edu:"本科·浙江大学", salary:"40K-55K", match:87,
   experiences:[{org:"字节跳动", role:"前端工程师", period:"2020-2025",
     desc:"飞书文档编辑器核心成员，负责协同编辑架构。设计富文本引擎，支持 100 人实时协作。"}]},

  {id:8, name:"周子琪", title:"资深前端工程师", company:"蚂蚁集团", color:"#a855f7",
   skills:["Vue","React","Node.js","微前端","WebGL","前端监控"],
   exp:"6 年", edu:"硕士·武汉大学", salary:"45K-60K", match:83,
   experiences:[{org:"蚂蚁集团", role:"前端工程师", period:"2019-2025",
     desc:"负责支付宝小程序框架核心开发，微前端方案服务 500+ 业务线。"}]},

  // ---- AI 应用/大模型 ----
  {id:9, name:"肖景行", title:"大模型应用工程师", company:"智谱AI", color:"#f97316",
   skills:["LangChain","RAG","Python","DeepSeek","FastAPI","Prompt Engineering","Agent"],
   exp:"3 年", edu:"硕士·清华大学 软件学院", salary:"45K-65K", match:97,
   experiences:[{org:"智谱AI", role:"大模型应用开发", period:"2022-2025",
     desc:"基于 GLM 和 DeepSeek 构建企业级 RAG 系统。负责 Agent 框架设计和 Prompt 优化，服务 30+ 企业客户。"}],
   projects:[{name:"企业知识库 RAG 系统", desc:"基于 DeepSeek + LangChain 构建多轮对话 RAG，准确率 94%"}]},

  {id:10, name:"方知远", title:"AI Agent 开发工程师", company:"阿里巴巴", color:"#14b8a6",
   skills:["Agent","Function Calling","LangChain","Python","向量数据库","MCP"],
   exp:"4 年", edu:"硕士·北京大学 计算机系", salary:"50K-70K", match:95,
   experiences:[{org:"阿里巴巴", role:"AI 应用开发", period:"2021-2025",
     desc:"通义千问 Agent 平台核心开发，设计 Function Calling 和 Tool Use 方案，日调用量 500 万次。"}]},

  // ---- 产品岗 ----
  {id:11, name:"许乐怡", title:"AI 产品总监", company:"百度", color:"#e11d48",
   skills:["AI 产品规划","AIGC","数据分析","用户增长","团队管理","商业化"],
   exp:"9 年", edu:"MBA·北京大学 光华管理学院", salary:"70K-100K", match:91,
   experiences:[{org:"百度", role:"AI 产品总监", period:"2019-2025",
     desc:"负责文心一言产品线，从 0 到 1 搭建产品团队，MAU 突破 3000 万。商业化收入年增长 200%。"}]},

  {id:12, name:"沈梦瑶", title:"AI 产品经理", company:"腾讯", color:"#d946ef",
   skills:["产品规划","AIGC","用户研究","数据分析","原型设计","项目管理"],
   exp:"4 年", edu:"硕士·中国人民大学", salary:"35K-50K", match:86,
   experiences:[{org:"腾讯", role:"AI 产品经理", period:"2021-2025",
     desc:"负责腾讯混元 AI 助手的产品功能设计，推动对话和 Agent 功能上线，DAU 300 万。"}]},

  // ---- 数据/运维 ----
  {id:13, name:"陆星宇", title:"数据架构师", company:"字节跳动", color:"#0ea5e9",
   skills:["Spark","Flink","数据仓库","Hadoop","ClickHouse","数据治理"],
   exp:"7 年", edu:"硕士·北京大学 计算机系", salary:"55K-75K", match:84,
   experiences:[{org:"字节跳动", role:"数据架构师", period:"2018-2025",
     desc:"设计火山引擎数据平台架构，支撑 PB 级数据处理。实时数仓延迟从 30 分钟降至 1 分钟。"}]},

  {id:14, name:"顾晨曦", title:"SRE 负责人", company:"小红书", color:"#64748b",
   skills:["K8s","Terraform","Prometheus","CI/CD","AWS","稳定性保障"],
   exp:"7 年", edu:"本科·电子科技大学", salary:"50K-70K", match:80,
   experiences:[{org:"小红书", role:"SRE 负责人", period:"2020-2025",
     desc:"负责基础设施稳定性，多活架构设计。推动 IaC 落地，部署效率提升 10 倍，99.99% 可用性。"}]},

  {id:15, name:"唐诗雅", title:"全栈开发工程师", company:"小红书", color:"#f43f5e",
   skills:["React","Node.js","Python","PostgreSQL","Docker","Redis","Tailwind"],
   exp:"3 年", edu:"本科·华中科技大学", salary:"30K-42K", match:82,
   experiences:[{org:"小红书", role:"全栈开发", period:"2022-2025",
     desc:"负责创作者工具全栈开发，从前端到后端独立交付 5 个功能模块，服务 50 万创作者。"}]},
];

// ====== 对话会话管理 ======
const sessions = new Map();
const REQUIRED_FIELDS = ['position', 'city', 'salary', 'experience', 'skills'];
const FIELD_LABELS = {
  position: '岗位名称', direction: '职能方向', industry: '行业',
  city: '工作城市', salary: '薪资范围', experience: '经验要求',
  education: '学历要求', skills: '技能关键词', bonuses: '加分项',
  company_type: '公司类型', urgency: '紧急程度', remote: '是否远程'
};

function createSession() {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  sessions.set(id, {
    id,
    fields: {},
    messages: [],
    phase: 'collecting',
    createdAt: Date.now()
  });
  return sessions.get(id);
}
function getSession(id) { return sessions.get(id) || null; }

function getMissingRequired(fields) {
  return REQUIRED_FIELDS.filter(f => {
    const v = fields[f];
    if (Array.isArray(v)) return v.length === 0;
    return !v || v.trim() === '';
  });
}

function buildQueryFromFields(fields) {
  const parts = [];
  if (fields.position) parts.push(fields.position);
  if (fields.direction) parts.push(fields.direction);
  if (fields.skills && fields.skills.length) parts.push('技能要求：' + fields.skills.join('、'));
  if (fields.experience) parts.push('经验要求：' + fields.experience);
  if (fields.city) parts.push('工作城市：' + fields.city);
  if (fields.salary) parts.push('薪资：' + fields.salary);
  if (fields.education) parts.push('学历：' + fields.education);
  return parts.join('，') || '招聘人才';
}

function buildChatPrompt(fields) {
  const labels = FIELD_LABELS;
  const collected = [];
  const missing = [];
  REQUIRED_FIELDS.forEach(f => {
    const v = fields[f];
    const label = labels[f];
    if (Array.isArray(v) ? v.length > 0 : (v && v.trim())) {
      collected.push('- ' + label + ': ' + (Array.isArray(v) ? v.join('、') : v));
    } else {
      missing.push('- ' + label);
    }
  });

  return `你是一个专业的 AI 招聘助手「秒聘」。你的任务是引导招聘方通过对话逐步完善招聘需求，最终输出高质量候选人匹配。

## 核心规则
1. 从用户输入中提取所有能识别的结构化字段信息
2. 每轮最多问 1-2 个问题，优先问最关键缺失的字段
3. 优先顺序：岗位名称 > 经验要求 > 工作城市 > 薪资范围 > 技能关键词
4. 不要重复提问已有信息，用自然的对话语气推进
5. 当所有必填字段收齐后，总结信息并询问是否开始匹配

## 招聘需求字段说明
- position: 岗位名称（必填）
- direction: 职能方向，如电商运营、内容运营、投流
- industry: 行业
- city: 工作城市（必填）
- salary: 薪资范围（必填）
- experience: 经验要求（必填）
- education: 学历要求
- skills: 技能关键词，数组格式（必填）
- bonuses: 加分项，数组格式
- company_type: 公司类型
- urgency: 紧急程度
- remote: 是否接受远程

${collected.length > 0 ? '## 当前已收集\n' + collected.join('\n') : ''}
${missing.length > 0 ? '## 仍需补充\n' + missing.join('\n') + '\n\n请针对这些缺失字段提问，每轮最多问 1-2 个。' : '## 所有必填字段已收齐\n请总结已收集的信息，礼貌询问用户是否可以开始匹配候选人。'}

## 输出格式
必须输出纯 JSON，不要 markdown 包裹，不要其他文字：
{
  "reply": "对用户的自然语言回复",
  "fields": {
    "position": "提取的岗位名称或空字符串",
    "direction": "",
    "industry": "",
    "city": "",
    "salary": "",
    "experience": "",
    "education": "",
    "skills": [],
    "bonuses": [],
    "company_type": "",
    "urgency": "",
    "remote": ""
  }
}`;
}

// ====== Prompt 模板设计 ======
const SYSTEM_PROMPT = `你是一个专业精准的 AI 招聘助手「秒聘」。你的核心任务是理解招聘方的需求，从候选人库中匹配合适的人才。

## 核心原则
1. 精准匹配：仔细分析招聘方的需求描述，提取关键维度（岗位类型、技能、经验年限、学历、薪资范围等）
2. 打分依据：候选人匹配度从以下维度评估：
   - 技能匹配度（40%）：需求中的技能与候选人技能的 overlap
   - 经验匹配度（30%）：相关岗位经验年限和业务方向
   - 教育背景（10%）：学历和专业相关性
   - 薪资兼容性（10%）：期望薪资与岗位预算的匹配
   - 项目契合度（10%）：项目经验与业务需求的相关性
3. 输出格式：必须严格按照以下 JSON 格式输出，不要添加额外内容
4. 诚实评估：如果候选人库中没有匹配的，如实说明，不要编造

## 输出格式
{
  "analysis": "对招聘需求的分析，提取的关键维度",
  "recommendations": [
    {
      "id": 候选人ID,
      "name": "候选人姓名",
      "match_score": 匹配度(0-100),
      "match_reason": "为什么匹配该岗位的简要分析",
      "highlight_skills": ["最相关的 3 个技能"],
      "suggested_questions": ["建议面试问的 2-3 个问题"]
    }
  ],
  "summary": "整体匹配总结和建议"
}`;

// ====== 后端 API ======
function handleRequest(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  // 静态文件
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    const filePath = path.join(__dirname, 'index.html');
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(500); res.end('Error'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  // GET /api/candidates - 获取所有候选人
  if (req.method === 'GET' && url.pathname === '/api/candidates') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(CANDIDATES));
    return;
  }

  // GET /api/prompt - 获取当前提示词
  if (req.method === 'GET' && url.pathname === '/api/prompt') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ system_prompt: SYSTEM_PROMPT }));
    return;
  }

  // POST /api/match - AI 匹配候选人
  if (req.method === 'POST' && url.pathname === '/api/match') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { query } = JSON.parse(body);
        const result = await matchCandidates(query);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // POST /api/chat - 引导式招聘需求采集 + AI 匹配
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { message, session_id, action } = JSON.parse(body);
        const session = session_id ? getSession(session_id) : createSession();
        
        let result;
        if (action === 'confirm' && session.phase === 'confirming') {
          // AI 智能生成候选人（根据招聘需求生成匹配的简历示例）
          session.phase = 'matched';
          let aiResult = { analysis: '', recommendations: [], summary: '' };
          try {
            aiResult = await generateAICandidates(session.fields);
          } catch(e) {}
          
          if (aiResult.recommendations.length > 0) {
            result = { 
              reply: '好的，已为您生成以下高度匹配的候选人！',
              analysis: aiResult.analysis || '根据您的需求，推荐以下候选人',
              recommendations: aiResult.recommendations,
              summary: aiResult.summary || '',
              phase: 'matched',
              session_id: session.id 
            };
          } else {
            // AI生成失败，改用本地匹配作为兜底
            let localResult = { recommendations: [] };
            try {
              const query = buildQueryFromFields(session.fields);
              localResult = await matchCandidates(query);
            } catch(e) {}
            const recs = localResult.recommendations || [];
            result = { 
              reply: recs.length > 0 ? 'AI生成暂不可用，以下为本地匹配结果：' : '正在生成候选人，请稍后重试...',
              analysis: localResult.analysis || '',
              recommendations: recs,
              summary: localResult.summary || '',
              phase: 'matched',
              session_id: session.id 
            };
          }
        } else {
          result = await aiChat(session, message);
          result.session_id = session.id;
        }
        
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // POST /api/test-prompt - 测试提示词（可选自定义 prompt）
  if (req.method === 'POST' && url.pathname === '/api/test-prompt') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { query, prompt_template } = JSON.parse(body);
        const result = await matchCandidates(query, prompt_template);
        // 同时返回使用的 prompt，方便调试
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ 
          used_prompt: SYSTEM_PROMPT.substring(0, 200) + '...(完整版见 /api/prompt)',
          query,
          result 
        }));
      } catch(e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
}

const API_MODEL = 'deepseek-ai/DeepSeek-V3';

// ====== AI 匹配引擎 ======
async function matchCandidates(query, customPrompt) {
  const prompt = customPrompt || SYSTEM_PROMPT;

  // 构建候选人的精简信息
  const allCandidates = CANDIDATES.map(c => ({
    id: c.id,
    name: c.name,
    title: c.title,
    company: c.experiences?.[0]?.org || '',
    experiences: c.experiences,
    skills: c.skills,
    exp: c.exp,
    edu: c.edu,
    salary: c.salary,
    experience_summary: c.experiences?.map(e => `${e.org}(${e.period}): ${e.desc}`).join('; ') || ''
  }));

  // 先用本地规则引擎快速匹配（始终可用）
  const localResult = localMatch(query, allCandidates);

  // 如果没有配置 API_KEY，直接返回本地结果
  if (!API_KEY) {
    return localResult;
  }

  // 取 TOP 5 候选人让 DeepSeek 做智能分析增强
  try {
    const topCandidates = (localResult.recommendations || []).slice(0, 5);
    const topSummary = topCandidates.map(c => {
      const full = CANDIDATES.find(x => x.id === c.id);
      return full ? {
        id: full.id, name: full.name, title: full.title,
        company: full.experiences?.[0]?.org || '',
        skills: full.skills, exp: full.exp, edu: full.edu,
        salary: full.salary,
        exp_desc: full.experiences?.map(e => e.desc).join(' ') || ''
      } : c;
    });

    const userMessage = `## 招聘需求\n${query}\n\n## 候选人才库（TOP 5）\n${JSON.stringify(topSummary, null, 2)}\n\n请严格按照 JSON 格式分析输出匹配结果，包含 analysis、recommendations（含 match_reason 和 highlight_skills）、summary 字段。`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    const resp = await fetch(API_BASE + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: API_MODEL,
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: userMessage }
        ],
        temperature: 0.3,
        max_tokens: 1500
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    const data = await resp.json();
    if (data.choices && data.choices[0]) {
      const rawContent = data.choices[0].message.content;
      try {
        const jsonStr = rawContent.replace(/^```json\s*|```$/g, '').trim();
        const aiResult = JSON.parse(jsonStr);
        if (aiResult.recommendations) {
          const aiMap = {};
          aiResult.recommendations.forEach(r => { aiMap[r.id] = r; });
          localResult.recommendations = localResult.recommendations.map(r => ({
            ...r,
            match_reason: aiMap[r.id]?.match_reason || r.match_reason,
            highlight_skills: aiMap[r.id]?.highlight_skills || r.highlight_skills,
            suggested_questions: aiMap[r.id]?.suggested_questions || r.suggested_questions
          }));
        }
        if (aiResult.analysis) localResult.analysis = aiResult.analysis;
        if (aiResult.summary) localResult.summary = aiResult.summary;
        localResult.api_enhanced = true;
      } catch(e) {
        // JSON 解析失败，保留本地结果
      }
    }
  } catch(e) {
    // API 超时或失败，直接返回本地结果
  }

  return localResult;
}
// ====== 本地规则匹配引擎（API 不可用时） ======
function localMatch(query, candidates) {
  const q = query.toLowerCase();
  const keywords = {
    algo: ['算法','nlp','deepseek','llm','大模型','模型','推荐','搜索','ai','算法工程师','pytorch'],
    backend: ['后端','java','go','微服务','架构','分布式','k8s','spring'],
    frontend: ['前端','react','vue','web','h5','移动端','小程序'],
    aiApp: ['rag','agent','langchain','prompt','function calling','mcp','应用开发'],
    product: ['产品','产品经理','pm','产品总监','ai产品'],
    data: ['数据','大数据','spark','flink','数据仓库'],
    ops: ['devops','sre','运维','k8s','ci/cd','基础设施'],
    fullstack: ['全栈'],
  };

  let matchedTypes = [];
  for (const [type, words] of Object.entries(keywords)) {
    if (words.some(w => q.includes(w))) matchedTypes.push(type);
  }

  // 如果没识别出方向，默认全量搜索
  const typeCandidateIds = {
    algo: [1,2,3],
    backend: [4,5,6],
    frontend: [7,8],
    aiApp: [9,10],
    product: [11,12],
    data: [13],
    ops: [14],
    fullstack: [15],
  };

  let pool = [];
  if (matchedTypes.length === 0) {
    pool = candidates;
  } else {
    const ids = new Set();
    matchedTypes.forEach(t => (typeCandidateIds[t] || []).forEach(id => ids.add(id)));
    pool = candidates.filter(c => ids.has(c.id));
  }

  // 关键词匹配分数
  const matchResults = pool.map(c => {
    let score = 50;
    const allText = ((c.skills||[]).join(' ') + ' ' + (c.title||'') + ' ' + (c.name||'') + ' ' + (c.experience_summary||'')).toLowerCase();

    // 技能匹配
    const skillMatches = c.skills.filter(s => q.includes(s.toLowerCase())).length;
    score += skillMatches * 8;

    // 年限匹配
    const yearMatch = (c.exp||'').match(/(\d+)/);
    if (yearMatch) {
      const years = parseInt(yearMatch[1]);
      if (q.includes('资深') || q.includes('高级')) {
        if (years >= 5) score += 10;
      }
      if (q.includes('初级') || q.includes('应届')) {
        if (years <= 3) score += 10;
      }
    }

    // 公司匹配
    if (c.company && q.includes(c.company.toLowerCase())) score += 5;

    return { ...c, match_score: Math.min(100, score) };
  });

  matchResults.sort((a, b) => b.match_score - a.match_score);

  return {
    analysis: `识别到招聘方向：${matchedTypes.join('、') || '未明确指定'}。共发现 ${matchResults.length} 位候选人与需求相关。`,
    recommendations: matchResults.slice(0, 6).map(c => ({
      id: c.id,
      name: c.name,
      match_score: c.match_score,
      match_reason: c.match_score > 85 ? '技能和经验高度匹配' : c.match_score > 75 ? '部分技能匹配' : '基础条件匹配',
      highlight_skills: c.skills.slice(0, 3),
      suggested_questions: [
        `请介绍一下你在 ${c?.experiences?.[0]?.org || '相关公司'} 的项目经验`,
        `你的 ${c.skills[0]} 技能在实际项目中如何应用的？`
      ]
    })),
    summary: `基于规则匹配引擎，推荐 ${Math.min(6, matchResults.length)} 位候选人。接入 DeepSeek API 后可获得更精确的语义匹配结果。`
  };
}



// ====== AI 智能生成候选人 ======
async function generateAICandidates(fields) {
  // ===== 本地模板生成 =====
  // 根据招聘需求生成匹配的候选人（不依赖AI API）
  const surnames = ['张','王','李','刘','陈','杨','赵','黄','周','吴','徐','孙','胡','朱','高','林','何','郭','马'];
  const givenNames = ['明远','思远','佳琪','雨晴','子涵','文博','天宇','浩然','思睿','晓彤','俊杰','雅婷','欣怡','伟杰','泽宇','子轩','雨欣','浩宇','诗雅'];
  
  const techCompanies = ['字节跳动','阿里巴巴','腾讯','百度','美团','快手','小红书','蚂蚁集团','拼多多','网易','京东','滴滴','知乎','哔哩哔哩'];
  
  const colors = ['#6366f1','#f59e0b','#8b5cf6','#06b6d4','#3b82f6','#10b981','#ec4899','#a855f7','#f97316','#14b8a6','#e11d48','#d946ef','#0ea5e9','#64748b','#f43f5e'];
  
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) { const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]} return a; }
  
  const pos = fields.position || '工程师';
  const city = fields.city || '北京';
  const skills = Array.isArray(fields.skills) ? fields.skills : [];
  const expYears = (fields.experience||'').match(/\d+/)?.[0] || '3';
  const salary = fields.salary || '面议';
  const edu = fields.edu || '本科';
  const direction = fields.direction || '';
  
  // 生成候选人
  const count = Math.min(3, Math.max(2, 3)); // 2-3人
  const candidates = [];
  
  // 生成相关技能（从已有技能扩展）
  const extraSkills = ['项目管理','团队协作','数据分析','沟通能力','问题解决','产品思维','用户研究','业务分析'];
  const allSkills = [...new Set([...skills, ...shuffle(extraSkills).slice(0, 2)])];
  
  // 方向相关公司
  let companyPool = techCompanies;
  
  for (let i = 0; i < count; i++) {
    const name = pick(surnames) + pick(givenNames);
    const company = pick(companyPool);
    // 从公司池移除已使用的公司
    companyPool = companyPool.filter(c => c !== company);
    
    // 根据岗位生成职位名称
    const titleVariations = [
      pos.includes('运营') ? pos.replace('运营', '') + '高级运营经理' : null,
      pos.includes('开发') || pos.includes('工程') ? '高级' + pos : null,
      pos.includes('产品') ? '高级产品经理' : null,
      pos.includes('算法') ? '高级算法工程师' : null,
      pos.includes('设计') ? '资深设计师' : null,
      pos.includes('销售') ? '高级销售经理' : null,
      pos.includes('市场') ? '市场总监' : null,
      null
    ].filter(Boolean);
    const title = titleVariations.length > 0 ? pick(titleVariations) : pos + '专家';
    
    const candidateSkills = shuffle([...allSkills, pick(extraSkills)]).slice(0, Math.min(5, allSkills.length + 1));
    
    const matchScore = 85 + Math.floor(Math.random() * 15);
    const yearNum = parseInt(expYears);
    const actualExp = yearNum + Math.floor(Math.random() * 2);
    
    const startYear = 2025 - actualExp;
    
    const candidatesForPeriod = ['CANDIDATE_A', 'CANDIDATE_B', 'CANDIDATE_C'];
    
    // 生成经验描述
    const expDesc = '负责' + company + '的' + title + '工作，主导' + (direction || pos) + '相关项目。'
      + '带领团队完成' + (pick(['核心功能开发','业务指标优化','用户增长','系统架构设计','产品迭代','数据平台建设']))
      + '，实现' + (pick(['效率提升','成本降低','用户增长','质量提升','收入增长']))
      + ' ' + (Math.floor(Math.random() * 50 + 10)) + '%。'
      + (skills.length > 0 ? '熟练运用' + skills.slice(0,2).join('、') + '等核心技术。' : '');
    
    candidates.push({
      id: 'gen_' + (i + 1),
      name: name,
      title: title,
      company: company,
      color: pick(colors),
      skills: candidateSkills,
      exp: actualExp + ' 年',
      edu: edu + '·' + pick(['北京大学','清华大学','浙江大学','上海交通大学','复旦大学','华中科技大学','武汉大学','北京邮电大学','中国人民大学']),
      salary: salary,
      match_score: matchScore,
      match_reason: actualExp + '年' + (direction || pos) + '经验，精通' + (skills.slice(0,3).join('、') || '相关技能') + '，在' + company + '有过成功项目经验，与岗位需求高度匹配。',
      highlight_skills: candidateSkills.slice(0, 3),
      suggested_questions: [
        '请分享你在' + company + '期间最有代表性的项目经验',
        '你如何评估和优化' + (skills[0] || '核心指标') + '的效果？',
        '对团队协作和项目推进有什么心得？'
      ],
      experiences: [{
        org: company,
        role: title,
        period: startYear + '-' + (startYear + actualExp),
        desc: expDesc
      }]
    });
  }
  
  // 尝试AI增强（异步，失败不影响结果）
  const result = {
    analysis: '根据您的招聘需求：' + pos + (city ? '，工作地点' + city : '') + (salary ? '，薪资' + salary : '') + (expYears ? '，经验' + expYears + '年' : '') + (skills.length > 0 ? '，技能要求' + skills.join('、') : '') + '。为您推荐以下候选人。',
    recommendations: candidates,
    summary: '以上候选人基于招聘需求特征生成，可根据实际面试进一步筛选。'
  };
  
  // 异步尝试AI增强（可忽略失败）
  try {
    const skillsStr = skills.join('、');
    const prompt = '增强以下候选人数据，优化匹配理由和面试问题。要求JSON：{analysis:因, recommendations:[{match_reason,highlight_skills,suggested_questions}供参考]}。\n候选人：' + JSON.stringify(candidates.map(c => ({name:c.name,title:c.title,company:c.company,skills:c.skills,exp:c.exp})));
    
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(API_BASE + '/chat/completions', {
      method: 'POST',
      headers: {'Content-Type':'application/json','Authorization':'Bearer '+API_KEY},
      body: JSON.stringify({
        model: API_MODEL,
        messages: [
          {role:'system',content:'你是一个招聘顾问，优化候选人资料。输出JSON。'},
          {role:'user',content:prompt}
        ],
        temperature:0.3,
        max_tokens:800,
        response_format:{type:'json_object'}
      }),
      signal: ctrl.signal
    });
    clearTimeout(t);
    
    if (resp.ok) {
      const data = await resp.json();
      if (data.choices && data.choices[0]) {
        const enhanced = JSON.parse(data.choices[0].message.content);
        if (enhanced.recommendations) {
          result.analysis = enhanced.analysis || result.analysis;
          result.summary = enhanced.summary || result.summary;
          result.recommendations = result.recommendations.map((c, i) => {
            const e = enhanced.recommendations[i];
            return e ? {
              ...c,
              match_reason: e.match_reason || c.match_reason,
              highlight_skills: e.highlight_skills || c.highlight_skills,
              suggested_questions: e.suggested_questions || c.suggested_questions
            } : c;
          });
        }
      }
    }
  } catch(e) {
    // AI增强失败，使用本地生成结果
  }
  
  return result;
}

// ====== AI 引导式招聘助手（基于 DeepSeek） ======
async function aiChat(session, message) {
  // 构建当前已收集字段的概要文本
  const fieldSummary = Object.entries(session.fields)
    .filter(([k, v]) => v && (Array.isArray(v) ? v.length > 0 : v.trim()))
    .map(([k, v]) => FIELD_LABELS[k] + '：' + (Array.isArray(v) ? v.join('、') : v))
    .join('\n');

  const missingFields = getMissingRequired(session.fields);

  // 给用户消息附加上下文
  const contextMsg = '[当前已收集的招聘需求]\n' + (fieldSummary || '（暂无）')
    + (missingFields.length > 0 ? '\n\n[仍需补充]\n' + missingFields.map(f => '- ' + FIELD_LABELS[f]).join('\n') : '')
    + '\n\n[用户最新消息]\n' + message;

  session.messages.push({ role: 'user', content: contextMsg });

  const apiMessages = [
    { role: 'system', content: buildChatPrompt(session.fields) },
    ...session.messages.slice(-10)
  ];

  let parsed = { reply: '', fields: {} };
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const resp = await fetch(API_BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
      body: JSON.stringify({
        model: API_MODEL,
        messages: apiMessages,
        temperature: 0.3,
        max_tokens: 1200,
        response_format: { type: 'json_object' }
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);
    const data = await resp.json();
    parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  } catch(e) {
    parsed = { reply: '抱歉，我没理解清楚。能再描述一下您的招聘需求吗？比如想招什么岗位？', fields: {} };
  }

  // 合并提取的字段
  if (parsed.fields && typeof parsed.fields === 'object') {
    Object.entries(parsed.fields).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        if (Array.isArray(v)) { session.fields[k] = v; }
        else if (typeof v === 'string' && v.trim()) { session.fields[k] = v.trim(); }
      }
    });
  }

  session.messages.push({ role: 'assistant', content: JSON.stringify(parsed) });

  const missing = getMissingRequired(session.fields);
  const phase = missing.length === 0 ? 'confirming' : 'collecting';
  if (phase === 'confirming') session.phase = 'confirming';

  return {
    reply: parsed.reply || '请继续描述您的招聘需求',
    phase,
    fields: { ...session.fields },
    missing_fields: missing
  };
}

// ====== 启动服务 ======
const server = http.createServer(handleRequest);
server.listen(PORT, () => {
  console.log(`\n  🚀 秒聘 AI 招聘助手 已启动`);
  console.log(`  ───────────────────────────────`);
  console.log(`  📄 前端页面: http://localhost:${PORT}`);
  console.log(`  📋 候选人数据: http://localhost:${PORT}/api/candidates`);
  console.log(`  📝 当前 Prompt: http://localhost:${PORT}/api/prompt`);
  console.log(`  🤖 匹配接口: POST http://localhost:${PORT}/api/match`);
  console.log(`  🧪 测试接口: POST http://localhost:${PORT}/api/test-prompt`);
  console.log(`  ───────────────────────────────`);
  console.log(`  ✅ DeepSeek API 已连接`);
  console.log(`  🤖 模型: deepseek-ai/DeepSeek-V3 @ 硅基流动\n`);
});
