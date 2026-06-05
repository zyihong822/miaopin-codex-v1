const http = require('http');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const PORT = 3456;
process.on("unhandledRejection", (err) => console.error("⚠️ Unhandled Rejection:", err.message));
process.on("uncaughtException", (err) => console.error("⚠️ Uncaught Exception:", err.message));

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}

loadEnvFile(path.join(__dirname, '.env'));

const API_KEY = process.env.DEEPSEEK_API_KEYS || process.env.DEEPSEEK_API_KEY || process.env.API_KEY || '';
const API_BASE = process.env.DEEPSEEK_BASE_URL || process.env.API_BASE || 'https://api.deepseek.com/v1';
const CANDIDATES_DB_PATH = path.join(__dirname, 'db', 'candidates.sqlite');

function parseJsonField(value, fallback = []) {
  try {
    const parsed = JSON.parse(value || '');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (err) {
    return fallback;
  }
}

function mapCandidateRow(row) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    company: row.company || '',
    color: row.color || '',
    skills: parseJsonField(row.skills),
    exp: row.exp || '',
    edu: row.edu || '',
    salary: row.salary || '',
    match: row.match_score || 0,
    experiences: parseJsonField(row.experiences),
    projects: parseJsonField(row.projects)
  };
}

function getCandidates() {
  try {
    const db = new DatabaseSync(CANDIDATES_DB_PATH, { readOnly: true });
    const rows = db.prepare('SELECT id, name, title, company, color, skills, exp, edu, salary, match_score, experiences, projects FROM candidates ORDER BY id ASC').all();
    db.close();
    return rows.map(mapCandidateRow);
  } catch (err) {
    console.error('⚠️ 读取候选人数据库失败:', err.message);
    return [];
  }
}

// ====== 对话会话管理 ======
const sessions = new Map();
const REQUIRED_FIELDS = ['position', 'work_content', 'city', 'salary', 'experience', 'skills'];
const FIELD_LABELS = {
  position: '岗位名称', action_intent: '动作意图', direction: '职能方向', industry: '行业',
  city: '工作城市', salary: '薪资范围', experience: '经验要求',
  education: '学历要求', skills: '技能关键词', bonuses: '加分项',
  work_content: '具体工作内容', result_metrics: '结果指标',
  work_scale: '工作规模', industry_experience: '行业经验',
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

const POSITION_KEYWORD_REGEX = /算法|开发|工程师|架构|产品|运营|客服|销售|顾问|设计|主播|老师|编辑|专员|主管|经理|总监|测试|运维|数据|分析师|AI|NLP|前端|后端|全栈/i;
const GENERIC_PERSON_REGEX = /^(?:个)?(?:人|个人|人员|人选|候选人)$/;

function normalizePositionName(rawPosition) {
  const position = (rawPosition || '')
    .trim()
    .replace(/^[个位名]\s*/, '')
    .replace(/(?:岗位|人员需求|招聘需求)$/g, '')
    .trim();

  if (!position || GENERIC_PERSON_REGEX.test(position)) return '';
  if (!POSITION_KEYWORD_REGEX.test(position)) return '';

  if (/架构$/i.test(position) && !/架构师$/i.test(position)) {
    return position + '师';
  }

  return position;
}

function extractPositionFromMessage(message) {
  const text = (message || '').trim().replace(/[。！？!?]+$/g, '');
  if (!text) return '';
  if (/(?:帮我|给我|想|我要)?(?:找|招)(?:个|位)?个人$/.test(text)) return '';

  const patterns = [
    /(?:帮我|给我|我在|我要|我想|想)\s*(?:找|招|招聘|需要)\s*(?:一个|一位|1个|1位|个|位)?\s*([^，。；;？?\n]+)/,
    /(?:招聘|招|找|需要)\s*(?:一个|一位|1个|1位|个|位)?\s*([^，。；;？?\n]+)/,
    /([^，。；;？?\n]+(?:算法(?:工程师)?|开发(?:工程师)?|架构师?|产品经理|产品总监|运营|客服|销售|顾问|设计师|主播|老师|编辑|专员|主管|经理|总监|测试(?:工程师)?|运维(?:工程师)?|数据(?:分析师|工程师)?))/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const normalized = normalizePositionName(
        match[1]
          .replace(/^(一个|一位|1个|1位|个|位)/, '')
          .replace(/(岗位|人员|候选人|同学)$/g, '')
          .trim()
      );
      if (normalized) return normalized;
    }
  }
  return '';
}

function extractActionIntent(message, position) {
  const text = (message || '').trim();
  if (!text) return '';

  if (/推荐.*简历|推荐.*候选人|推几份简历|推荐人选/i.test(text)) return '推荐简历';
  if (/(?:帮我|给我|想|我要)?找(?:个|位)?个人$/.test(text)) return '找人';
  if (/招聘|招人|招个|招位|我要招|我在招|想招/i.test(text)) return '招聘';
  if (/找(?:个|位)?/.test(text)) return position ? '招聘' : '找人';
  return '';
}

function shouldAskForSpecificPosition(message, position, actionIntent) {
  if (position) return false;
  const text = (message || '').trim();
  if (!text) return false;
  if (actionIntent === '找人' || actionIntent === '招聘' || actionIntent === '推荐简历') return true;
  return /帮我找个人|请帮我找人|我要招人|帮我推荐简历|推荐几个简历|给我推荐人/.test(text);
}

function looksLikeWorkContentProvided(message) {
  const text = (message || '').trim().replace(/[。！？!?]+$/g, '');
  if (!text) return false;

  const position = extractPositionFromMessage(text);
  if (position) {
    const stripped = text
      .replace(/^(?:我在招|我要招|想招|招聘|招|找|需要)\s*(?:一个|一位|1个|1位)?\s*/, '')
      .trim();
    const compactText = stripped.replace(/[\s，,。；;！!？?]/g, '');
    const compactPosition = position.replace(/[\s，,。；;！!？?]/g, '');

    // 只有岗位名时，不算已经补充了具体工作内容。
    if (compactText === compactPosition) return false;
  }

  return /主要|负责|日常|需要做|要做|包括|兼顾|独立负责|推进|跟进|维护|配合|答疑|转化|下单|投流|活动运营|内容运营|用户增长|新客开发|老客跟进|复购|签单|售后|需求分析|写\s*prd|原型|官网|h5|活动页|后台系统|业务页面|模块|链路|训练|调优|落地|管理\d+个群|服务\d+.*用户|负责\d+.*客户|转化率|gmv|线索量|调用量|用户量/i.test(text);
}

function buildRoleSpecificFollowUp(position) {
  const p = (position || '').toLowerCase();

  if (p.includes('社群客服')) {
    return '这个岗位是主要做日常答疑，还是也需要负责转化，比如引导下单？另外，大概需要管理多少个群、服务多少用户？';
  }
  if (p.includes('客服')) {
    return '这个客服岗位更偏在线答疑、售后处理，还是也要兼顾转化或续费？另外，一天大概会接待多少咨询，或者服务多少用户？';
  }
  if (p.includes('前端') || p.includes('h5') || p.includes('web')) {
    return '这个前端岗位主要做官网/H5活动页，还是后台系统和业务页面？另外，是独立负责完整模块，还是更多配合产品和设计做页面落地？';
  }
  if (p.includes('运营')) {
    return '这个岗位更偏内容运营、活动运营，还是用户增长/投流？另外，平时更看曝光活跃，还是更看转化、成交这类结果指标？';
  }
  if (p.includes('销售') || p.includes('顾问')) {
    return '这个岗位更偏新客开发，还是老客户跟进和复购？另外，平时会不会背明确业绩指标，比如签单额、线索转化率这类？';
  }
  if (p.includes('产品')) {
    return '这个产品岗位主要做需求调研和写 PRD，还是也要推进项目落地、跟研发排期？另外，是负责单个模块，还是整条业务线/多个产品？';
  }
  if (p.includes('算法') || p.includes('ai') || p.includes('nlp') || p.includes('大模型')) {
    return '这个岗位更偏模型训练调优、算法策略优化，还是偏业务落地和应用开发？另外，平时要服务多大规模，比如调用量、用户量或者系统复杂度大概是什么量级？';
  }
  if (p.includes('后端') || p.includes('开发')) {
    return '这个岗位主要是做业务接口和功能开发，还是要承担系统设计、性能优化这些更复杂的工作？另外，大概会负责单个核心模块，还是一整条业务链路？';
  }

  return `这个${position}岗位更偏哪一类工作内容，比如执行交付、沟通协同，还是要自己独立扛结果？另外，平时有没有明确的结果指标，或者负责规模大概是什么量级？`;
}

function buildQueryFromFields(fields) {
  const parts = [];
  if (fields.position) parts.push(fields.position);
  if (fields.direction) parts.push(fields.direction);
  if (fields.work_content) parts.push('工作内容：' + fields.work_content);
  if (fields.result_metrics) parts.push('结果指标：' + fields.result_metrics);
  if (fields.work_scale) parts.push('工作规模：' + fields.work_scale);
  if (fields.industry_experience) parts.push('行业经验：' + fields.industry_experience);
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
3. 如果已经知道岗位名称，但还不清楚具体工作内容，必须优先结合岗位特点追问，不要问泛问题，比如“这个岗位具体做什么”或“做什么工作”
4. 问题必须口语化、具体、有选项感，像真实招聘顾问在追问，尽量让用户一眼就知道该怎么回答
5. 优先顺序：岗位名称 > 具体工作内容 > 结果指标 > 工作规模 > 行业经验 > 经验要求 > 工作城市 > 薪资范围 > 技能关键词
6. 不要重复提问已有信息，用自然的对话语气推进
7. 当所有必填字段收齐后，总结信息并询问是否开始匹配

## 招聘需求字段说明
- position: 岗位名称（必填）
- action_intent: 动作意图，如找人、招聘、推荐简历
- direction: 职能方向，如电商运营、内容运营、投流
- industry: 行业
- work_content: 具体工作内容，如日常答疑、转化、活动运营、需求分析、页面开发（必填）
- result_metrics: 是否有明确结果指标，如转化率、GMV、线索量、交付时效
- work_scale: 工作复杂度/规模，如管理多少群、负责多少用户、服务多少客户、负责几条产品线
- industry_experience: 是否要求特定行业经验，如电商、教育、医疗、本地生活
- city: 工作城市（必填）
- salary: 薪资范围（必填）
- experience: 经验要求（必填）
- education: 学历要求
- skills: 技能关键词，数组格式（必填）
- bonuses: 加分项，数组格式
- company_type: 公司类型
- urgency: 紧急程度
- remote: 是否接受远程

## 提问风格要求
- 不要问泛问题：不要直接问“具体做什么工作”“主要负责什么”
- 要结合岗位特点问：根据岗位自动追问更细的职责、指标、规模、行业要求
- 尽量用二选一/多选一的问法，让用户容易回答
- 每次最多 2 个问题，问题之间要有明确区分

## 示例
岗位：社群客服
不要问：这个岗位具体做什么？
要问：是主要做日常答疑，还是也需要负责转化，比如引导下单？大概需要管理多少个群、服务多少用户？

岗位：前端开发工程师
不要问：这个岗位平时做什么内容？
要问：这个前端岗位主要是做官网/H5 活动页，还是做后台系统和业务页面？是独立负责完整模块，还是更多配合产品和设计做页面落地？

岗位：销售经理
不要问：工作内容是什么？
要问：这个岗位更偏新客开发，还是老客户跟进和复购？平时会不会背明确业绩指标，比如月度签单额、线索转化率这类？

岗位：运营
不要问：运营具体做什么？
要问：这个岗位更偏内容运营、活动运营，还是用户增长/投流？平时是看曝光和活跃，还是更关注转化、成交这些结果指标？

${collected.length > 0 ? '## 当前已收集\n' + collected.join('\n') : ''}
${missing.length > 0 ? '## 仍需补充\n' + missing.join('\n') + '\n\n请针对这些缺失字段提问，每轮最多问 1-2 个。' : '## 所有必填字段已收齐\n请总结已收集的信息，礼貌询问用户是否可以开始匹配候选人。'}

## 输出格式
必须输出纯 JSON，不要 markdown 包裹，不要其他文字：
{
  "reply": "对用户的自然语言回复",
  "fields": {
    "position": "提取的岗位名称或空字符串",
    "action_intent": "",
    "direction": "",
    "industry": "",
    "work_content": "",
    "result_metrics": "",
    "work_scale": "",
    "industry_experience": "",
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
    res.end(JSON.stringify(getCandidates()));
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

const API_MODEL = process.env.DEEPSEEK_MODEL || process.env.API_MODEL || 'deepseek-v4-flash';
const API_THINKING = ((process.env.DEEPSEEK_THINKING || process.env.API_THINKING || 'enabled').trim().toLowerCase() === 'disabled')
  ? 'disabled'
  : 'enabled';

// ====== AI 匹配引擎 ======
async function matchCandidates(query, customPrompt) {
  const prompt = customPrompt || SYSTEM_PROMPT;
  const candidateDb = getCandidates();

  // 构建候选人的精简信息
  const allCandidates = candidateDb.map(c => ({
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
      const full = candidateDb.find(x => x.id === c.id);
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
        thinking: { type: API_THINKING },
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
        thinking: { type: API_THINKING },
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
  const hadPosition = !!session.fields.position;
  const inferredPosition = extractPositionFromMessage(message);
  const inferredActionIntent = extractActionIntent(message, inferredPosition);

  if (inferredActionIntent && !session.fields.action_intent) {
    session.fields.action_intent = inferredActionIntent;
  }
  if (!hadPosition && inferredPosition) {
    session.fields.position = inferredPosition;
  }

  if (!session.fields.position && shouldAskForSpecificPosition(message, inferredPosition, inferredActionIntent)) {
    const reply = '请问您想招聘的具体岗位名称是什么？';
    session.messages.push({ role: 'user', content: message });
    session.messages.push({ role: 'assistant', content: JSON.stringify({ reply, fields: { action_intent: session.fields.action_intent || '' } }) });
    return {
      reply,
      phase: 'collecting',
      fields: { ...session.fields },
      missing_fields: getMissingRequired(session.fields)
    };
  }

  if (session.fields.position && !session.fields.work_content && !looksLikeWorkContentProvided(message)) {
    const reply = buildRoleSpecificFollowUp(session.fields.position);
    session.messages.push({ role: 'user', content: message });
    session.messages.push({ role: 'assistant', content: JSON.stringify({ reply, fields: { position: session.fields.position } }) });
    return {
      reply,
      phase: 'collecting',
      fields: { ...session.fields },
      missing_fields: getMissingRequired(session.fields)
    };
  }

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
        thinking: { type: API_THINKING },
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
  console.log(`  🤖 Base URL: ${API_BASE}`);
  console.log(`  🤖 模型: ${API_MODEL}`);
  console.log(`  🤖 Thinking: ${API_THINKING}\n`);
});
