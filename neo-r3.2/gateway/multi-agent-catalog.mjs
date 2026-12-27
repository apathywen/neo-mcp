// Configuration-only catalog for AI handoffs and app capabilities.
// It never stores credentials and never executes a handoff. The host must bind
// an authenticated client and an approved app scope before using the plan.
export const aiClients = Object.freeze([
  {id:'codex',label:'Codex',transport:'mcp',roles:['request','execute','review']},
  {id:'chatgpt',label:'ChatGPT',transport:'mcp',roles:['request','review']},
  {id:'claude',label:'Claude',transport:'mcp',roles:['request','review']},
  {id:'cursor',label:'Cursor',transport:'mcp',roles:['request','execute','review']},
  {id:'gemini',label:'Gemini',transport:'mcp',roles:['request','review']},
  {id:'windsurf',label:'Windsurf',transport:'mcp',roles:['request','execute','review']},
  {id:'openai-api',label:'OpenAI API agent',transport:'api',roles:['request','execute','review']},
  {id:'anthropic-api',label:'Anthropic API agent',transport:'api',roles:['request','execute','review']},
  {id:'google-api',label:'Google AI API agent',transport:'api',roles:['request','execute','review']},
  {id:'grok',label:'Grok',transport:'api',roles:['request','review']},
  {id:'perplexity',label:'Perplexity',transport:'api',roles:['request','review']},
  {id:'deepseek',label:'DeepSeek',transport:'api',billing:'provider_free_tier',roles:['request','execute','review']},
  {id:'qwen',label:'Qwen',transport:'api',billing:'provider_free_tier',roles:['request','execute','review']},
  {id:'kimi',label:'Kimi',transport:'api',roles:['request','review']},
  {id:'mistral',label:'Mistral',transport:'api',roles:['request','execute','review']},
  {id:'coze',label:'Coze',transport:'api',roles:['request','review']},
  {id:'ollama',label:'Ollama',transport:'local',billing:'free_local',roles:['request','execute','review']},
  {id:'llama-local',label:'Local Llama',transport:'local',billing:'free_local',roles:['request','execute','review']},
  {id:'lmstudio',label:'LM Studio',transport:'local',billing:'free_local',roles:['request','execute','review']},
  {id:'jan',label:'Jan',transport:'local',billing:'free_local',roles:['request','execute','review']},
  {id:'gemma-local',label:'Local Gemma',transport:'local',billing:'free_local',roles:['request','execute','review']},
  {id:'phi-local',label:'Local Phi',transport:'local',billing:'free_local',roles:['request','execute','review']}
])

export const appCapabilities = Object.freeze([
  {id:'files',label:'Files',platforms:['mac','windows','linux','iphone','android'],actions:['search','read','transfer']},
  {id:'project',label:'Project files',platforms:['mac','windows','linux'],actions:['status','syntax_check','isolated_patch','receipt']},
  {id:'wechat',label:'WeChat',platforms:['mac','iphone'],actions:['open','select_conversation','draft']},
  {id:'douyin',label:'Douyin',platforms:['mac','iphone'],actions:['open','search','draft']},
  {id:'x',label:'X / Twitter',platforms:['mac','iphone'],actions:['open','search','draft']},
  {id:'gmail',label:'Gmail',platforms:['mac','iphone'],actions:['open','search','draft']},
  {id:'browser',label:'Safari / Chrome',platforms:['mac','windows','linux','iphone','android'],actions:['open','search','read_preview']},
  {id:'photos',label:'Photos',platforms:['mac','iphone'],actions:['select','one_time_read']},
  {id:'camera',label:'Camera',platforms:['iphone','android'],actions:['one_time_capture']},
  {id:'documents',label:'Word / Excel / PowerPoint',platforms:['mac','windows'],actions:['open','read_preview','draft']},
  {id:'github',label:'GitHub',platforms:['mac','windows','linux','iphone','android'],actions:['open','search','project_receipt']},
  {id:'notion',label:'Notion',platforms:['mac','windows','linux','iphone','android'],actions:['open','search','draft']},
  {id:'telegram',label:'Telegram',platforms:['mac','iphone','android'],actions:['open','draft']},
  {id:'slack',label:'Slack',platforms:['mac','windows','linux','iphone','android'],actions:['open','search','draft']},
  {id:'discord',label:'Discord',platforms:['mac','windows','linux','iphone','android'],actions:['open','search','draft']}
])

const ids=new Set(aiClients.map(x=>x.id))
const apps=new Map(appCapabilities.map(x=>[x.id,x]))
const validId=x=>typeof x==='string'&&/^[a-z0-9-]{2,40}$/.test(x)
const fail=status=>({ok:false,status})

export function discoverMultiAgent({connected=[]}={}){
  const active=new Set(Array.isArray(connected)?connected.filter(validId):[])
  return {ok:true,clients:aiClients.map(x=>({...x,connected:active.has(x.id)})),apps:appCapabilities.map(x=>({...x}))}
}

// Create a bounded handoff plan. This is deliberately a preflight only API.
// Execution remains in the existing MCP invoke path and returns its own receipt.
export function planAgentHandoff({from,to,task,apps:requested=[],connected=[],grants={}}={}){
  if(!ids.has(from)||!ids.has(to)||from===to)return fail('invalid_agents')
  if(typeof task!=='string'||!task.trim()||task.length>1000)return fail('invalid_task')
  if(!Array.isArray(requested)||requested.length>8||requested.some(x=>!validId(x)||!apps.has(x)))return fail('invalid_apps')
  const active=new Set(Array.isArray(connected)?connected:[])
  const checks=[
    {name:'source_connected',status:active.has(from)?'ready':'blocked'},
    {name:'target_connected',status:active.has(to)?'ready':'blocked'},
    {name:'app_scopes',status:requested.every(x=>grants[x]===true)?'ready':'blocked'},
    {name:'task_bound',status:'ready'}
  ]
  const blocked=checks.find(x=>x.status==='blocked')
  return {ok:!blocked,status:blocked?'blocked':'ready',from,to,task:task.trim(),apps:requested.map(id=>({id,label:apps.get(id).label,actions:[...apps.get(id).actions]})),checks,blockedAt:blocked?checks.indexOf(blocked)+1:undefined,execute:'neo_invoke_required'}
}
