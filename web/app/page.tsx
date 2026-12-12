"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { buildGeneratedChartData } from "../lib/analytics";
import { profileDataset, parseDateValue } from "../lib/profile";
import { buildSemanticModel } from "../lib/semantic";
import { buildChangeInvestigation } from "../lib/investigation";
import { discoverInsights } from "../lib/insights";
import { simulateScenario } from "../lib/scenario";
import { detectJoinKeys, joinDatasets } from "../lib/joins";
import { buildForecast } from "../lib/forecast";
import { authClient } from "../lib/auth-client";
import AuthScreen from "../components/auth-screen";
import AnalyticalWorkspace from "../components/analytical-workspace";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Boxes, BriefcaseBusiness, CalendarDays, LogOut,
  ChevronDown, ChevronRight, CircleHelp, Command, Database, Download, FileSpreadsheet, Filter,
  LayoutDashboard, LifeBuoy, Menu, Package, PanelLeftClose, Plus, Search, Settings2,
  ShoppingBag, Sparkles, Target, TrendingUp, Upload, Users, Wallet, X, Zap, Bot, Send, MessageSquareText, History, Trash2, Bookmark, ChevronUp, PanelRightClose, Mic, MicOff, GitMerge, ArrowLeft
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie,
  LineChart, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis
} from "recharts";

type RowData = Record<string, any>;
type Order = { id: string; date: Date; customer: string; city: string; category: string; product: string; qty: number; sales: number; cost: number; status: string; raw?: RowData; measureName?: string };

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
const shortMoney = (n: number) => n >= 1e9 ? "$" + (n/1e9).toFixed(2) + "B" : n >= 1e6 ? "$" + (n/1e6).toFixed(2) + "M" : n >= 1000 ? "$" + (n/1000).toFixed(1) + "K" : money(n);
const palette = ["#9B8AFB", "#64C7B5", "#F6B96B", "#78A9FF", "#F28C9D", "#A8B8CB"];

function demoRows(): Order[] {
  const categories = ["Technology", "Home & Living", "Apparel", "Beauty", "Sports", "Grocery"];
  const products = ["Wireless headphones", "Smart watch", "Coffee maker", "Everyday hoodie", "Hydrating serum", "Yoga mat", "Desk lamp", "Running shoes", "Power bank", "Storage set", "Skin care kit", "Protein snacks"];
  const cities = ["New York", "Jersey City", "Boston", "Chicago", "Austin", "Seattle", "Atlanta"];
  const rows: Order[] = [];
  for (let i=0;i<420;i++) {
    const d = new Date(2025, Math.floor(i/36), 1 + ((i*7)%26));
    const category = categories[(i*7 + Math.floor(i/8))%categories.length];
    const product = products[(i*5)%products.length];
    const qty = 1 + ((i*3)%4);
    const sales = Math.round((24 + ((i*37)%280) + qty*19)*100)/100;
    rows.push({id:"ORD-"+(71000+i),date:d,customer:"Customer "+String(1+(i*13)%178).padStart(3,"0"),city:cities[(i*11)%cities.length],category,product,qty,sales,cost:sales*(.43+((i%7)*.025)),status:i%19===0?"Returned":i%11===0?"Pending":"Completed"});
  }
  return rows;
}

const demo = demoRows();
const nav = [
  { label: "Overview", key: "Overview", icon: LayoutDashboard, section: "WORKSPACE" },
  { label: "Ask Ivy", key: "Ask Ivy", icon: Bot },
  { label: "Investigate", key: "Investigate", icon: Activity },
  { label: "Insights", key: "Automated insights", icon: Sparkles },
  { label: "Forecast", key: "Forecast", icon: TrendingUp },
  { label: "What-if Simulator", key: "Scenario analysis", icon: Zap, section: "ANALYSIS" },
  { label: "SQL Studio", key: "Ask with SQL", icon: Command },
  { label: "Data & Connectors", key: "Data connectors", icon: Database },
  { label: "Reports", key: "Reports", icon: FileSpreadsheet },
  { label: "Alerts", key: "Alerts", icon: Bell },
  { label: "Workspaces", key: "Workspaces", icon: Boxes },
  { label: "Settings", key: "Settings", icon: Settings2 },
];

function normalizeRow(raw: RowData, i: number, preferredMeasure?: string | null, preferredDateColumn?: string | null): Order | null {
  const entries=Object.entries(raw).filter(([k,v])=>k.trim()!==""&&v!==null&&v!==undefined&&String(v).trim()!=="");
  if(!entries.length) return null;
  const keyMap=Object.keys(raw).reduce((acc,k)=>{acc[k.toLowerCase().replace(/[^a-z0-9]/g,"")]=k;return acc;},{} as Record<string,string>);
  const find=(...keys:string[])=>{for(const candidate of keys){const actual=keyMap[candidate.toLowerCase().replace(/[^a-z0-9]/g,"")];if(actual!==undefined&&raw[actual]!==""&&raw[actual]!==null&&raw[actual]!==undefined)return raw[actual];}return undefined;};
  const parseNumber=(value:any):number|null=>{
    if(typeof value==="number") return Number.isFinite(value)?value:null;
    const text=String(value??"").trim();if(!text)return null;
    const accounting=text.startsWith("(")&&text.endsWith(")")?"-"+text.slice(1,-1):text;
    const cleaned=accounting.replace(/[$,%\s]/g,"").replace(/,/g,"");
    if(!/^-?\d+(\.\d+)?$/.test(cleaned))return null;
    const n=Number(cleaned);return Number.isFinite(n)?n:null;
  };
  const dateKey=preferredDateColumn || Object.keys(raw).find(k=>/(^|_)(date|time|timestamp|datetime|week|month|period)(_|$)/i.test(k)||/date|timestamp/i.test(k));
  const dateRaw=dateKey?raw[dateKey]:find("order_date","date","timestamp","created_at","week");
  const parsedDate=parseDateValue(dateRaw);
  const numericKeys=entries.filter(([k])=>k!==dateKey).map(([k,v])=>({key:k,values:parseNumber(v)===null?[]:[parseNumber(v)!],score:0}));
  const measureWords=/(sales|revenue|amount|total|profit|income|salary|wage|score|rating|performance|productivity|grade|marks|price|cost|quantity|units|hours|attendance|visits|views|clicks|traffic|spend|expense|balance|temperature|fuel|cpi|unemployment|value|count|duration|distance|weight|height|age)/i;
  const excludedWords=/(^|_)(id|code|zip|postal|year|month|day|flag|index|number|store|employee|student|patient)(_|$)/i;
  const candidates=numericKeys.filter(x=>x.values.length>=1&&!excludedWords.test(x.key));
  const chosen=candidates.sort((a,b)=>{
    const score=(x:typeof a)=> (measureWords.test(x.key)?100:0)+(x.key.toLowerCase().includes("weekly_sales")?50:0)+(x.values.length/Math.max(entries.length,1))*10;
    return score(b)-score(a);
  })[0];
  const measure=preferredMeasure || chosen?.key;
  const measureValue=measure?(parseNumber(raw[measure])??0):1;
  const quantityRaw=find("quantity","qty","units_sold","units","item_quantity");
  const qty=Math.max(0,parseNumber(quantityRaw)??1);
  // Store, customer, and employee IDs identify entities, not transactions.
  const id=String(find("order_id","invoice_id","transaction_id","receipt_id","id")??"ROW-"+(i+1));
  const categoricalKeys=entries.filter(([k])=>k!==dateKey&&k!==measure&&!numericKeys.some(n=>n.key===k)).map(([k])=>k);
  const identifierKeys=entries.filter(([k])=>/(^|_)(store|employee|student|patient|department|team|region|branch|site|location|group|class|category|segment|id|code)(_|$)/i.test(k)).map(([k])=>k);
  const dimensionKeys=[...new Set([...categoricalKeys,...identifierKeys])].filter(k=>!/(employee.?name|student.?name|patient.?name|customer.?name|(^|_)id(_|$)|identifier|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)/i.test(k));
  const categoryKey=dimensionKeys.find(k=>/(department|category|team|region|segment|class|group|type|store)/i.test(k))||dimensionKeys[0];
  const productKey=dimensionKeys.find(k=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))||null;
  const customerKey=categoricalKeys.find(k=>/(employee|student|patient|customer|person|name)/i.test(k));
  const locationKey=categoricalKeys.find(k=>/(city|location|store|region|country|site|branch)/i.test(k));
  const statusKey=Object.keys(raw).find(k=>/(status|outcome|result|state|active|approved)/i.test(k));
  const category=categoryKey?String(raw[categoryKey]):"All records";
  const product=productKey?String(raw[productKey]):"All records";
  return {
    id,date:parsedDate||new Date(0),
    customer:customerKey?String(raw[customerKey]):"Unspecified",
    city:locationKey?String(raw[locationKey]):"Unspecified",
    category,product,qty,sales:measureValue,cost:0,
    status:statusKey?String(raw[statusKey]):"Recorded",
    raw,measureName:measure||"No numeric measure detected"
  } as Order;
}

export default function Home() {
  const authState = authClient.useSession();
  const authSession: any = authState.data;
  const authPending = authState.isPending;
  const [workspaceName,setWorkspaceName] = useState("Private workspace");
  const [rows,setRows] = useState<Order[]>(demo);
  const [outlierReviewOpen,setOutlierReviewOpen] = useState(false);
  const [outlierDecisions,setOutlierDecisions] = useState<Record<string,string>>({});
  const [dataset,setDataset] = useState("Demo commerce dataset");
  const [savedDatasetId,setSavedDatasetId] = useState<string|null>(null);
  const [sqlQuestion,setSqlQuestion] = useState("");
  const [sqlResult,setSqlResult] = useState<any>(null);
  const [sqlLoading,setSqlLoading] = useState(false);
  const [sqlError,setSqlError] = useState("");
  const [connectorCatalog,setConnectorCatalog] = useState<any[]>([]);
  const [connectorInfo,setConnectorInfo] = useState<any>(null);
  const [connectorLoading,setConnectorLoading] = useState(false);
  const [connectorImporting,setConnectorImporting] = useState(false);
  const [connectorError,setConnectorError] = useState("");
  const [connectorSchema,setConnectorSchema] = useState("public");
  const [connectorTable,setConnectorTable] = useState("");
  const [selectedConnector,setSelectedConnector] = useState<string>("");
  const [datasetVersions,setDatasetVersions] = useState<any[]>([]);
  const [datasetVersion,setDatasetVersion] = useState<number|null>(null);
  const [restoringVersion,setRestoringVersion] = useState(false);
  const [datasetProfile,setDatasetProfile] = useState<any>({kind:"Retail / sales",metric:"Sales",numericColumns:["sales"],categoricalColumns:["category","product"],dimensionColumns:["category","product"],headers:["sales","date","category","product"],dateColumn:"date",rowCount:demo.length});
  const [datasetIntroOpen,setDatasetIntroOpen] = useState(true);
  const semanticModel = useMemo(()=>buildSemanticModel(datasetProfile),[datasetProfile]);
  const [active,setActive] = useState("Overview");
  const [investigateTab,setInvestigateTab] = useState("Trends & metrics");
  const [range,setRange] = useState("All time");
  const [investigationPeriodDays,setInvestigationPeriodDays] = useState(30);
  const [forecastGranularity,setForecastGranularity] = useState<"month"|"day">("month");
  const [forecastHorizon,setForecastHorizon] = useState(3);
  const [category,setCategory] = useState("All categories");
  const [statusFilter,setStatusFilter] = useState("All statuses");
  const [chartFilter,setChartFilter] = useState<{field:string;value:string}|null>(null);
  const [savedViews,setSavedViews] = useState<any[]>([]);
  const [savedViewsLoaded,setSavedViewsLoaded] = useState(false);
  const [savedViewName,setSavedViewName] = useState("");
  const [activeSavedView,setActiveSavedView] = useState("");
  const [cleaningField,setCleaningField] = useState("");
  const [cleaningAction,setCleaningAction] = useState("trim");
  const [filtersOpen,setFiltersOpen] = useState(false);
  const [search,setSearch] = useState("");
  const [notice,setNotice] = useState("");
  const [sidebarOpen,setSidebarOpen] = useState(true);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [accountMenuOpen,setAccountMenuOpen] = useState(false);
  const [chatOpen,setChatOpen] = useState(false);
  const [welcomeOpen,setWelcomeOpen] = useState(false);
  const displayName = String(authSession?.user?.name || "").trim() || "there";
  const [chatInput,setChatInput] = useState("");
  const [chatBusy,setChatBusy] = useState(false);
  const [chatHistory,setChatHistory] = useState<any[]>([]);
  const [chatHistoryLoaded,setChatHistoryLoaded] = useState(false);
  const [activeChatId,setActiveChatId] = useState("legacy");
  const activeChatHistory = useMemo(()=>chatHistory.filter((m:any)=>(m.conversationId||"legacy")===activeChatId),[chatHistory,activeChatId]);
  const conversations = useMemo(()=>{
    const grouped=new Map<string,any[]>();
    chatHistory.forEach((m:any)=>{const id=m.conversationId||"legacy";const list=grouped.get(id)||[];list.push(m);grouped.set(id,list);});
    return [...grouped.entries()].map(([id,messages])=>({id,title:String(messages.find((m:any)=>m.role==="user")?.content||"Previous conversation").slice(0,64),updatedAt:messages[messages.length-1]?.createdAt})).sort((a,b)=>new Date(b.updatedAt||0).getTime()-new Date(a.updatedAt||0).getTime());
  },[chatHistory]);
  const [savedAnalyses,setSavedAnalyses] = useState<any[]>([]);
  const [showAllSavedAnalyses,setShowAllSavedAnalyses] = useState(false);
  const [savingAnalysis,setSavingAnalysis] = useState(false);
  const [voiceListening,setVoiceListening] = useState(false);
  const [voiceError,setVoiceError] = useState("");
  const [chatChart,setChatChart] = useState<any>(null);
  const [whatIf,setWhatIf] = useState(8);
  const [scenarioPrice,setScenarioPrice] = useState(5);
  const [scenarioCost,setScenarioCost] = useState(0);
  const [scenarioDiscount,setScenarioDiscount] = useState(0);
  const [scenarioElasticity,setScenarioElasticity] = useState(-1);
  const [scenarioTraffic,setScenarioTraffic] = useState(0),[scenarioConversion,setScenarioConversion] = useState(0),[scenarioReturns,setScenarioReturns] = useState(0),[scenarioMarketing,setScenarioMarketing] = useState(0),[scenarioMarketingReturn,setScenarioMarketingReturn] = useState(2),[scenarioShipping,setScenarioShipping] = useState(0),[scenarioOperating,setScenarioOperating] = useState(0),[scenarioInventory,setScenarioInventory] = useState(100);
  const [metric,setMetric] = useState("Sales");
  const fileRef = useRef<HTMLInputElement>(null);
  const [datasetLibrary,setDatasetLibrary] = useState<any[]>([]);
  const [libraryOpen,setLibraryOpen] = useState(false);
  const [uploadingFiles,setUploadingFiles] = useState(false);
  const [uploadProgress,setUploadProgress] = useState({file:"",current:0,total:0,percent:0});
  const [uploadErrors,setUploadErrors] = useState<string[]>([]);
  const [relationshipDatasets,setRelationshipDatasets] = useState<any[]>([]);
  const [joinLeftId,setJoinLeftId] = useState("");
  const [joinRightId,setJoinRightId] = useState("");
  const [joinCandidates,setJoinCandidates] = useState<any[]>([]);
  const [joinKey,setJoinKey] = useState("");
  const [joinType,setJoinType] = useState<"inner"|"left">("left");
  const [joinResult,setJoinResult] = useState<any>(null);
  const [joinLoading,setJoinLoading] = useState(false);
  const [joinError,setJoinError] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const speechRecognitionRef = useRef<any>(null);
  useEffect(()=>{
    const userId=authSession?.user?.id;
    if(!userId)return;
    const key="insightpeer-welcome-seen:"+userId;
    try { if(!sessionStorage.getItem(key)){setWelcomeOpen(true);sessionStorage.setItem(key,"1");} } catch { setWelcomeOpen(true); }
  },[authSession?.user?.id]);
  useEffect(()=>{
    if(active!=="Data connectors"||!authSession?.user?.id)return;
    let cancelled=false;setConnectorLoading(true);setConnectorError("");
    fetch("/api/connectors",{credentials:"same-origin"}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load connector status.");return data;}).then(data=>{
      if(cancelled)return;
      setConnectorCatalog(Array.isArray(data.connectors)?data.connectors:[]);
      setConnectorInfo(data.postgresql||null);
      const tables=Array.isArray(data.postgresql?.tables)?data.postgresql.tables:[];
      if(tables.length){setConnectorSchema(tables[0].table_schema);setConnectorTable(tables[0].table_name);}
    }).catch(error=>{if(!cancelled)setConnectorError(error.message||"Could not load connectors.");}).finally(()=>{if(!cancelled)setConnectorLoading(false);});
    return ()=>{cancelled=true;};
  },[active,authSession?.user?.id]);
  useEffect(()=>{
    if(active!=="Data model"||!authSession?.user?.id)return;
    let cancelled=false;
    fetch("/api/datasets?list=1",{credentials:"same-origin"}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load saved datasets.");return data;}).then(data=>{
      if(cancelled)return;const items=Array.isArray(data.datasets)?data.datasets:[];setRelationshipDatasets(items);
      if(items.length>=2){setJoinLeftId(items[0].id);setJoinRightId(items[1].id);}
    }).catch(error=>{if(!cancelled)setJoinError(error.message||"Could not load saved datasets.");});
    return ()=>{cancelled=true;};
  },[active,authSession?.user?.id]);
  useEffect(()=>{
    if(!chatOpen&&voiceListening){speechRecognitionRef.current?.stop();setVoiceListening(false);}
  },[chatOpen,voiceListening]);
  useEffect(()=>{
    const userId=authSession?.user?.id;
    setSavedViewsLoaded(false);
    if(!userId){setSavedViews([]);return;}
    try { const stored=localStorage.getItem("insightpeer-saved-views-v1:"+userId);setSavedViews(stored?JSON.parse(stored):[]); } catch { setSavedViews([]); }
    setSavedViewsLoaded(true);
  },[authSession?.user?.id]);
  useEffect(()=>{
    const userId=authSession?.user?.id;
    if(userId&&savedViewsLoaded){try{localStorage.setItem("insightpeer-saved-views-v1:"+userId,JSON.stringify(savedViews));}catch{}}
  },[savedViews,savedViewsLoaded,authSession?.user?.id]);
  useEffect(()=>{
    const userId=authSession?.user?.id;
    if(!userId){setChatHistory([]);setSavedAnalyses([]);setChatHistoryLoaded(false);return;}
    let cancelled=false;
    let localMessages:any[]=[];
    try {
      const saved=localStorage.getItem("pulse-chat-history-v1:"+userId);
      localMessages=saved?JSON.parse(saved):[];
    } catch { localMessages=[]; }
    Promise.all([
      fetch("/api/analysis/snapshots",{credentials:"same-origin"}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load saved analyses.");return data;}),
      fetch("/api/chat/history",{credentials:"same-origin"}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not restore conversations.");return data;}).catch(()=>({messages:localMessages}))
    ]).then(([snapshots,history])=>{
      if(cancelled)return;
      setSavedAnalyses(Array.isArray(snapshots.snapshots)?snapshots.snapshots:[]);
      const merged=new Map<string,any>();
      [...localMessages,...(Array.isArray(history.messages)?history.messages:[])].forEach((m:any)=>merged.set(String(m.id),m));
      setChatHistory([...merged.values()].sort((a,b)=>new Date(a.createdAt).getTime()-new Date(b.createdAt).getTime()).slice(-200));
    }).catch(error=>{
      if(!cancelled){setSavedAnalyses([]);setChatHistory(localMessages);setNotice(error.message||"Saved account data could not be loaded. Refresh to retry.");}
    }).finally(()=>{if(!cancelled)setChatHistoryLoaded(true);});
    fetch("/api/datasets",{credentials:"same-origin"})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not restore your dataset.");return data;})
      .then(data=>{
        if(cancelled||!data.dataset||!Array.isArray(data.dataset.records)||!data.dataset.records.length)return;
        const restored=data.dataset;
        setSavedDatasetId(restored.id||null);
        const restoredProfile=profileDataset(restored.records,restored.fileName||restored.name);
        const restoredRows=restored.records.map((row:any,i:number)=>normalizeRow(row,i,restoredProfile.metric,restoredProfile.dateColumn)).filter(Boolean) as Order[];
        if(!restoredRows.length)return;
        restoredProfile.rowCount=restoredRows.length;
        setDatasetProfile(restoredProfile);setRows(restoredRows);setDataset(restored.name||restored.fileName||"Saved dataset");
        setDatasetVersions(Array.isArray(restored.versions)?restored.versions:[]);
        setDatasetVersion(Number(restored.version)||null);
        setNotice("Restored "+restoredRows.length.toLocaleString()+" records from saved dataset version "+restored.version+".");
      })
      .catch(error=>{if(!cancelled)setNotice(error.message||"Your saved dataset could not be restored.");});
    return ()=>{cancelled=true;};
  },[authSession?.user?.id]);
  useEffect(()=>{
    const userId=authSession?.user?.id;
    if(chatHistoryLoaded&&userId){
      try { localStorage.setItem("pulse-chat-history-v1:"+userId,JSON.stringify(chatHistory)); } catch {}
      fetch("/api/chat/history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:chatHistory.slice(-200)})}).catch(()=>{});
    }
  },[chatHistory,chatHistoryLoaded,authSession?.user?.id]);
  useEffect(()=>{
    if(!authSession?.user?.id)return;
    let cancelled=false;
    fetch("/api/workspace",{credentials:"same-origin"})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load workspace.");return data;})
      .then(data=>{if(!cancelled&&data.workspace?.name)setWorkspaceName(data.workspace.name);})
      .catch(()=>{if(!cancelled)setNotice("Your account is signed in, but the private workspace could not be loaded. Refresh the page or contact support.");});
    return ()=>{cancelled=true;};
  },[authSession?.user?.id]);
  useEffect(()=>{ chatEndRef.current?.scrollIntoView({behavior:"smooth"}); },[activeChatHistory,chatBusy]);
  function startNewChat() {
    const id="chat-"+(typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
    setActiveChatId(id);setChatInput("");setChatChart(null);setChatOpen(true);
  }
  function openConversation(id:string) { setActiveChatId(id);setChatInput("");setChatOpen(true); }

  const minDate = useMemo(()=>rows.reduce((m,r)=>r.date<m?r.date:m, rows[0]?.date ?? new Date()),[rows]);
  const maxDate = useMemo(()=>rows.reduce((m,r)=>r.date>m?r.date:m, rows[0]?.date ?? new Date()),[rows]);
  const filtered = useMemo(()=>{
    const cutoff = new Date(maxDate);
    if(range==="30 days") cutoff.setDate(cutoff.getDate()-30);
    if(range==="90 days") cutoff.setDate(cutoff.getDate()-90);
    if(range==="6 months") cutoff.setMonth(cutoff.getMonth()-6);
    if(range==="12 months") cutoff.setMonth(cutoff.getMonth()-12);
    return rows.filter(r=>(range==="All time" || r.date>=cutoff) && (category==="All categories" || r.category===category) &&
      (statusFilter==="All statuses" || r.status===statusFilter) &&
      (!chartFilter || ((String(r.raw?.[chartFilter.field] ?? "").trim() || "Missing")===chartFilter.value)) &&
      (!search || [r.id,r.customer,r.product,r.city,...Object.values(r.raw||{})].join(" ").toLowerCase().includes(search.toLowerCase())));
  },[rows,range,category,statusFilter,search,maxDate,chartFilter]);
  const investigation = useMemo(()=>{
    const dimension=datasetProfile.dimensionColumns?.[0];
    const metric=datasetProfile.metric;
    return buildChangeInvestigation(filtered,{
      periodDays:investigationPeriodDays,
      metricLabel:metric||"Record count",
      groupLabel:dimension||"Group",
      dateAccessor:(row:any)=>row.date,
      valueAccessor:(row:any)=>metric==="Record count"?1:metric&&row.raw?row.raw[metric]:row.sales,
      groupAccessor:(row:any)=>dimension&&row.raw?row.raw[dimension]:row.category
    });
  },[filtered,investigationPeriodDays,datasetProfile]);
  const forecastResult: any = useMemo(()=>{
    const metric=datasetProfile.metric;
    if(!datasetProfile.dateColumn)return {ready:false,reason:"A date or time field is required for forecasting.",bucketCount:0};
    return buildForecast(filtered,{
      granularity:forecastGranularity,
      horizon:forecastHorizon,
      dateAccessor:(row:any)=>row.date,
      valueAccessor:(row:any)=>metric==="Record count"?1:metric&&row.raw?row.raw[metric]:row.sales
    });
  },[filtered,datasetProfile,forecastGranularity,forecastHorizon]);
  const anomalySignals = useMemo(()=>{
    const field=datasetProfile.metric;
    if(!field||field==="Record count")return null;
    const values=filtered.map(row=>{const raw=row.raw?.[field];if(typeof raw==="number")return Number.isFinite(raw)?{row,value:raw}:null;const text=String(raw??"").trim();if(!text)return null;const cleaned=(text.startsWith("(")&&text.endsWith(")")?"-"+text.slice(1,-1):text).replace(/[$,%\s,]/g,"");const value=Number(cleaned);return Number.isFinite(value)?{row,value}:null;}).filter((item):item is {row:Order;value:number}=>item!==null).sort((a,b)=>a.value-b.value);
    if(values.length<4)return {field,count:0,valid:values.length,lower:null,upper:null,median:null,examples:[] as {row:Order;value:number}[]};
    const quantile=(p:number)=>values[Math.floor((values.length-1)*p)].value;
    const q1=quantile(.25),median=quantile(.5),q3=quantile(.75),iqr=q3-q1,lower=q1-1.5*iqr,upper=q3+1.5*iqr;
    const flagged=values.filter(item=>item.value<lower||item.value>upper).sort((a,b)=>Math.abs(b.value-median)-Math.abs(a.value-median));
    return {field,count:flagged.length,valid:values.length,lower,upper,median,q1,q3,iqr,examples:flagged};
  },[filtered,datasetProfile.metric]);

  const automatedInsights = useMemo(()=>discoverInsights(filtered,{valueAccessor:(row:any)=>row.raw?.[datasetProfile.metric]??row.sales,dateAccessor:(row:any)=>datasetProfile.dateColumn?row.raw?.[datasetProfile.dateColumn]??row.date:row.date,groupAccessor:(row:any)=>{const field=datasetProfile.dimensionColumns?.[0];return field?row.raw?.[field]??"Unspecified": "All records";},metricLabel:datasetProfile.metric||"Record count",numericColumns:datasetProfile.numericColumns||[]}),[filtered,datasetProfile]);
  const insightSummary = useMemo(()=>{
    const numeric=datasetProfile.numericColumns||[],dimensions=datasetProfile.dimensionColumns||[],metric=datasetProfile.metric;
    const values=filtered.map((row:any)=>metric==="Record count"?1:Number(String(row.raw?.[metric]??row.sales??"").replace(/[$,%\s,]/g,""))).filter((v:number)=>Number.isFinite(v));
    const total=values.reduce((a:number,b:number)=>a+b,0),average=values.length?total/values.length:0;
    const missing=filtered.reduce((sum:number,row:any)=>sum+(datasetProfile.headers||[]).filter((field:string)=>row.raw?.[field]===null||row.raw?.[field]===undefined||String(row.raw?.[field]).trim()==="").length,0);
    const cells=filtered.length*(datasetProfile.headers||[]).length;
    return {records:filtered.length,fields:(datasetProfile.headers||[]).length,numeric:numeric.length,dimensions:dimensions.length,metric:metric||"Record count",valid:values.length,total,average,missing,missingPercent:cells?missing/cells*100:0,dateField:datasetProfile.dateColumn||null};
  },[filtered,datasetProfile]);
  const overviewSegmentRankings = useMemo(()=>{
    const metric=datasetProfile.metric;
    const fields=(datasetProfile.dimensionColumns||[]).slice(0,4);
    const parse=(value:any)=>{if(typeof value==="number")return Number.isFinite(value)?value:null;const raw=String(value??"").trim();if(!raw)return null;const normalized=(raw.startsWith("(")&&raw.endsWith(")")?"-"+raw.slice(1,-1):raw).replace(/[$,%\\s,]/g,"");const n=Number(normalized);return Number.isFinite(n)?n:null;};
    return fields.map((field:string)=>{
      const groups=new Map<string,{name:string,total:number,records:number}>();
      filtered.forEach((row:any)=>{const name=String(row.raw?.[field]??"Unspecified").trim()||"Unspecified";const value=metric==="Record count"?1:parse(row.raw?.[metric]??row.sales);if(value===null)return;const entry=groups.get(name)||{name,total:0,records:0};entry.total+=value;entry.records+=1;groups.set(name,entry);});
      const ranked=[...groups.values()].map(item=>({...item,average:item.records?item.total/item.records:0})).sort((a,b)=>b.total-a.total);
      return {field,ranked,top:ranked[0]||null,bottom:ranked.length>1?ranked[ranked.length-1]:null};
    }).filter(item=>item.ranked.length>0);
  },[filtered,datasetProfile]);
  const overviewPreparedAnswers = useMemo(()=>{
    const answers:any[]=[];
    answers.push({question:"What is happening in this business?",answer:insightSummary.valid?`${insightSummary.metric} totals ${insightSummary.total.toLocaleString(undefined,{maximumFractionDigits:1})} across ${insightSummary.valid.toLocaleString()} usable records, averaging ${insightSummary.average.toLocaleString(undefined,{maximumFractionDigits:1})} per record. This is the measured level in the current selection; whether it is good depends on targets and business context.`:"There is no usable primary measure in the current selection, so business performance cannot yet be summarized."});
    answers.push({question:"What changed recently?",answer:investigation&&investigation.changePercent!==null?`${investigation.metric} ${investigation.change>=0?"increased":"decreased"} by ${Math.abs(investigation.changePercent).toFixed(1)}% over the latest ${investigation.periodDays} days compared with the previous ${investigation.periodDays} days. The measured difference is ${investigation.change.toLocaleString(undefined,{maximumFractionDigits:1})}.`:"A reliable period-over-period change is not available. The selected records need usable dates and observations in both comparison windows."});
    const driver=investigation?.drivers?.[0];
    answers.push({question:"Which segment contributed most to the change?",answer:driver?`${driver.name} has the largest measured contribution among the groups compared: ${driver.contribution.toLocaleString(undefined,{maximumFractionDigits:1})}${driver.contributionShare===null?"":` (${driver.contributionShare.toFixed(1)}% of the net change)`}. This identifies where the change is recorded, not why it happened.`:"No segment contribution can be calculated for the current comparison window."});
    const top=overviewSegmentRankings[0]?.top,bottom=overviewSegmentRankings[0]?.bottom,dimension=overviewSegmentRankings[0]?.field;
    const segmentAnswer=top&&dimension?"By total "+insightSummary.metric+", "+top.name+" is the largest "+dimension.toLowerCase()+" segment ("+top.total.toLocaleString(undefined,{maximumFractionDigits:1})+" across "+top.records+" records). "+(bottom&&bottom.name!==top.name?bottom.name+" is the smallest by total. Compare per-record averages and business targets before calling either one an issue.":"Review segment size alongside business targets before deciding where action is needed."):"No categorical field is available for a segment ranking.";
    answers.push({question:"Which areas should I look at first?",answer:segmentAnswer});
    const signals=automatedInsights.slice(0,2).map((item:any)=>item.summary);
    answers.push({question:"What unusual patterns or risks were detected?",answer:signals.length?signals.join(" "):"The available automated checks did not find a strong statistical signal. This does not rule out risks that are not represented in the dataset."});
    answers.push({question:"What should the team do next?",answer:[...(investigation?.change<0?["Review the groups contributing most to the decline and check operational context."]:[]),...(automatedInsights.some((item:any)=>item.type==="concentration")?["Assess dependency on the leading segment."]:[]),...((anomalySignals?.count||0)>0?["Validate unusual source records with the data owner before changing them."]:[]),...(insightSummary.missing>0?["Check whether missing fields affect the decisions being made."]:[]),"Confirm explanations with business owners before treating an association as a cause."].slice(0,3).join(" ")});
    return answers;
  },[insightSummary,investigation,overviewSegmentRankings,automatedInsights,anomalySignals]);
  const totalSales = filtered.reduce((a,r)=>a+r.sales,0);
  const isRetailDataset = datasetProfile.kind === "Retail / sales";
  const hasOrderIdentifier = Boolean(datasetProfile.orderIdColumn);
  const totalOrders = hasOrderIdentifier ? new Set(filtered.map(r=>r.id)).size : filtered.length;
  const units = filtered.reduce((a,r)=>a+r.qty,0);
  const aov = hasOrderIdentifier && totalOrders ? totalSales/totalOrders : 0;
  const uniquePrimaryDimension = datasetProfile.dimensionColumns?.[0];
  const uniqueDimensionCount = uniquePrimaryDimension ? new Set(filtered.map(r=>String(r.raw?.[uniquePrimaryDimension] ?? ""))).size : 0;
  const primaryMetricLabel = String(datasetProfile.metric || "Primary measure");
  const averagePrimaryMetric = filtered.length ? totalSales/filtered.length : 0;
  const primaryMetricTotal = primaryMetricLabel === "Record count" ? filtered.length : totalSales;
  const primaryDimensionLabel = String(datasetProfile.dimensionColumns?.[0] || "Groups");
  const hasCost = filtered.some(r=>r.cost>0);
  const scenarioResult = useMemo(()=>simulateScenario({revenue:primaryMetricTotal,units,cost:hasCost?filtered.reduce((sum,row)=>sum+(Number(row.cost)||0),0):null,costAvailable:hasCost,priceChangePct:scenarioPrice,costChangePct:scenarioCost,discountChangePct:scenarioDiscount,demandElasticity:scenarioElasticity,trafficChangePct:scenarioTraffic,conversionChangePct:scenarioConversion,returnRateChangePct:scenarioReturns,marketingSpendChangePct:scenarioMarketing,marketingRevenuePerDollar:scenarioMarketingReturn,shippingCostChangePct:scenarioShipping,operatingCostChangePct:scenarioOperating,inventoryCapacityPct:scenarioInventory}),[primaryMetricTotal,units,hasCost,filtered,scenarioPrice,scenarioCost,scenarioDiscount,scenarioElasticity,scenarioTraffic,scenarioConversion,scenarioReturns,scenarioMarketing,scenarioMarketingReturn,scenarioShipping,scenarioOperating,scenarioInventory]);
  const profit = filtered.reduce((a,r)=>a+(r.sales-r.cost),0);
  const categories = [...new Set(rows.map(r=>r.category))].sort();
  const monthly = useMemo(()=>{
    const grouped = new Map<string,{month:string,sales:number,orders:Set<string>,sortKey:number}>();
    filtered.filter(r=>r.date.getTime()>0).forEach(r=>{const sortKey=new Date(r.date.getFullYear(),r.date.getMonth(),1).getTime();const month=r.date.toLocaleString("en-US",{month:"short",year:"2-digit"});if(!grouped.has(month))grouped.set(month,{month,sales:0,orders:new Set(),sortKey});const v=grouped.get(month)!;v.sales+=r.sales;v.orders.add(r.id);});
    return [...grouped.values()].map(v=>({month:v.month,sales:Math.round(v.sales),orders:v.orders.size,sortKey:v.sortKey})).sort((a,b)=>a.sortKey-b.sortKey);
  },[filtered]);
  const categoryData = useMemo(()=>{
    const m=new Map<string,number>();filtered.forEach(r=>m.set(r.category,(m.get(r.category)||0)+r.sales));
    return [...m.entries()].map(([name,value])=>({name,value:Math.round(value)})).sort((a,b)=>b.value-a.value);
  },[filtered]);
  const topProducts = useMemo(()=>{
    if(!datasetProfile.headers?.some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))) return [];
    const m=new Map<string,{name:string,sales:number,units:number}>();filtered.forEach(r=>{const v=m.get(r.product)||{name:r.product,sales:0,units:0};v.sales+=r.sales;v.units+=r.qty;m.set(r.product,v);});
    return [...m.values()].sort((a,b)=>b.sales-a.sales).slice(0,6);
  },[filtered,datasetProfile]);
  const recent = [...filtered].sort((a,b)=>b.date.getTime()-a.date.getTime()).slice(0,7);
  const recentColumns = (datasetProfile.headers||[]).filter((key:string)=>key in (recent[0]?.raw||{}));
  const dimensionName = uniquePrimaryDimension || "group";
  const hasProductField = (datasetProfile.headers||[]).some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k));
  const customerPerformance = useMemo(()=>{const m=new Map<string,{name:string,sales:number,orders:Set<string>}>();filtered.forEach(r=>{const v=m.get(r.customer)||{name:r.customer,sales:0,orders:new Set<string>()};v.sales+=r.sales;v.orders.add(r.id);m.set(r.customer,v);});return [...m.values()].map(v=>({...v,orders:v.orders.size})).sort((a,b)=>b.sales-a.sales).slice(0,20);},[filtered]);
  const cityPerformance = useMemo(()=>{const m=new Map<string,{name:string,sales:number,orders:Set<string>}>();filtered.forEach(r=>{const v=m.get(r.city)||{name:r.city,sales:0,orders:new Set<string>()};v.sales+=r.sales;v.orders.add(r.id);m.set(r.city,v);});return [...m.values()].map(v=>({...v,orders:v.orders.size})).sort((a,b)=>b.sales-a.sales);},[filtered]);
  const productPerformance = useMemo(()=>{const m=new Map<string,{name:string,sales:number,units:number}>();filtered.forEach(r=>{const v=m.get(r.product)||{name:r.product,sales:0,units:0};v.sales+=r.sales;v.units+=r.qty;m.set(r.product,v);});return [...m.values()].sort((a,b)=>b.sales-a.sales);},[filtered]);
  const insights = isRetailDataset ? [
    categoryData[0] ? categoryData[0].name+" is the top "+dimensionName+" in this selection, contributing "+(categoryData[0].value/Math.max(totalSales,1)*100).toFixed(1)+"% of sales." : "No "+dimensionName+" values are available in this selection.",
    topProducts[0] ? topProducts[0].name+" is the highest-selling product in this view." : (hasProductField?"No product activity in this selection.":"No product field was detected, so product rankings are unavailable."),
    hasCost ? "Estimated gross margin is "+(profit/Math.max(totalSales,1)*100).toFixed(1)+"% based on the supplied cost fields." : (hasProductField?"No cost field was detected, so margin analysis is unavailable.":"This file has no product or cost fields; product and margin analysis are unavailable.")
  ] : [
    categoryData[0] ? categoryData[0].name+" has the largest aggregate for "+primaryMetricLabel+" in the current selection." : "No dimension values are available for comparison.",
    "InsightPeer detected "+(datasetProfile.numericColumns||[]).length+" numeric fields and "+(datasetProfile.dimensionColumns||[]).length+" dimensions for analysis.",
    datasetProfile.dateColumn ? "A time field ("+datasetProfile.dateColumn+") is available for trend analysis." : "No date field was detected, so time-series analysis is unavailable."
  ];

  async function handleUpload(files:FileList|null){
    if(!files?.length||uploadingFiles)return;
    const selected=Array.from(files),errors:string[]=[];
    let lastSavedId:string|null=null;
    setUploadingFiles(true);setUploadErrors([]);
    try{
      let completed=0;
      for(let i=0;i<selected.length;i++){
        const file=selected[i],name=file.name.toLowerCase();
        setUploadProgress({file:file.name,current:i+1,total:selected.length,percent:0});
        try{
          if(!/\.(csv|xlsx|xls|json)$/.test(name))throw new Error("Unsupported file type. Use CSV, Excel or JSON.");
          let raw:RowData[]=[];
          if(name.endsWith(".csv")){
            const parsed=await new Promise<Papa.ParseResult<RowData>>((resolve,reject)=>Papa.parse<RowData>(file,{header:true,skipEmptyLines:true,complete:resolve,error:reject}));
            if(parsed.errors.length)throw new Error(parsed.errors[0].message);
            raw=parsed.data;
          }else if(name.endsWith(".xlsx")||name.endsWith(".xls")){
            const book=XLSX.read(await file.arrayBuffer(),{type:"array"});
            if(!book.SheetNames.length)throw new Error("Workbook has no worksheets.");
            raw=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{defval:""}) as RowData[];
          }else{
            const json=JSON.parse(await file.text());
            raw=Array.isArray(json)?json:(json.data||json.rows||json.records||json.results||json.orders||json.items||[]);
          }
          if(!Array.isArray(raw)||!raw.length||!raw[0]||typeof raw[0]!=="object"||Array.isArray(raw[0]))throw new Error("No tabular records with headers were found.");
          if(raw.length>25000)throw new Error("File exceeds 25,000 rows.");
          const profile=profileDataset(raw,file.name);
          const normalized=raw.map((row,j)=>normalizeRow(row,j,profile.metric,profile.dateColumn)).filter(Boolean) as Order[];
          if(!normalized.length)throw new Error("No readable rows after parsing.");
          profile.rowCount=normalized.length;
          const body=JSON.stringify({name:file.name,fileName:file.name,contentType:file.type||"application/octet-stream",records:raw,profile});
          if(new Blob([body]).size>3500000)throw new Error("Saved upload exceeds 3.5 MB.");
          const saved=await new Promise<any>((resolve,reject)=>{
            const xhr=new XMLHttpRequest();xhr.open("POST","/api/datasets");xhr.withCredentials=true;xhr.setRequestHeader("Content-Type","application/json");
            xhr.upload.onprogress=e=>{if(e.lengthComputable)setUploadProgress({file:file.name,current:i+1,total:selected.length,percent:Math.round(e.loaded/e.total*100)});};
            xhr.onerror=()=>reject(new Error("Network error while saving."));
            xhr.onload=()=>{let data:any={};try{data=JSON.parse(xhr.responseText||"{}");}catch{}if(xhr.status<200||xhr.status>=300)reject(new Error(data.error||"Save failed."));else resolve(data);};
            xhr.send(body);
          });
          if(saved?.datasetId)lastSavedId=String(saved.datasetId);
          completed++;
          const listResponse=await fetch("/api/datasets?list=1",{credentials:"same-origin"});
          const listData=await listResponse.json();
          setDatasetLibrary(Array.isArray(listData.datasets)?listData.datasets:[]);

        }catch(error:any){errors.push(file.name+": "+(error.message||"Upload failed."));}
      }
      const response=await fetch("/api/datasets?list=1",{credentials:"same-origin"}),data=await response.json();
      setDatasetLibrary(Array.isArray(data.datasets)?data.datasets:[]);
      const latestSavedId=(data.datasets||[]).find((item:any)=>item.id===lastSavedId);
      if(latestSavedId){
        const restore=await fetch("/api/datasets?datasetId="+encodeURIComponent(latestSavedId.id),{credentials:"same-origin"});
        const restored=await restore.json();
        if(restore.ok&&restored.dataset){
          const p=profileDataset(restored.dataset.records,restored.dataset.fileName||restored.dataset.name);
          const rows=restored.dataset.records.map((row:any,j:number)=>normalizeRow(row,j,p.metric,p.dateColumn)).filter(Boolean) as Order[];
          if(rows.length){p.rowCount=rows.length;setDatasetProfile(p);setRows(rows);setDataset(restored.dataset.name||latestSavedId.name);setSavedDatasetId(latestSavedId.id);setDatasetVersions(restored.dataset.versions||[]);setDatasetVersion(Number(restored.dataset.version)||null);setDatasetIntroOpen(true);}
        }
      }
      setUploadErrors(errors);
      setNotice("Uploaded "+completed+" of "+selected.length+" files. "+(errors.length?errors.length+" file(s) need attention.":"All files were saved."));
    }catch(error:any){setUploadErrors(errors);setNotice(error.message||"Upload failed.");}
    finally{setUploadingFiles(false);setUploadProgress({file:"",current:0,total:0,percent:0});if(fileRef.current)fileRef.current.value="";}
  }


  const chatAnalysis = useMemo(()=>{
    const summarize = (key:"category"|"product"|"customer"|"city"|"month") => {
      const groups = new Map<string,{sales:number;units:number;orders:Set<string>;customers:Set<string>}>();
      filtered.forEach(r=>{
        const name = key==="month" ? (r.date.getTime()>0?r.date.toLocaleString("en-US",{month:"short",year:"numeric"}):"Undated") : String(r[key] || "Unspecified");
        const value = groups.get(name) || {sales:0,units:0,orders:new Set<string>(),customers:new Set<string>()};
        value.sales += r.sales; value.units += r.qty; value.orders.add(r.id); value.customers.add(r.customer);
        groups.set(name,value);
      });
      return [...groups.entries()].map(([name,v])=>({name,sales:Number(v.sales.toFixed(2)),units:v.units,orders:v.orders.size,customers:v.customers.size})).sort((a,b)=>b.sales-a.sales);
    };
    const numericSummary:Record<string,any>={};
    const numericValues:Record<string,number[]>={};
    (datasetProfile.numericColumns||[]).forEach((key:string)=>{
      const values=filtered.map(r=>r.raw?.[key]).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(v=>{const s=String(v).trim();const n=Number((s.startsWith("(")&&s.endsWith(")")?"-"+s.slice(1,-1):s).replace(/[$,%\\s,]/g,""));return n;}).filter(Number.isFinite);
      numericValues[key]=values;
      const sorted=[...values].sort((a,b)=>a-b);
      const q=(p:number)=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))]:null;
      const mean=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
      const variance=mean===null?null:values.reduce((sum,v)=>sum+(v-mean)**2,0)/values.length;
      const q1=q(.25),q3=q(.75),iqr=q1!==null&&q3!==null?q3-q1:0;
      numericSummary[key]={count:values.length,missing:filtered.length-values.length,unique:new Set(values).size,min:sorted[0]??null,max:sorted[sorted.length-1]??null,mean,median:q(.5),q1,q3,standard_deviation:variance===null?null:Math.sqrt(variance),sum:values.reduce((a,b)=>a+b,0),iqr_outliers:iqr?values.filter(v=>v<q1!-1.5*iqr||v>q3!+1.5*iqr).length:0};
    });
    const correlations:Record<string,any>={};
    const numericKeys=Object.keys(numericValues).slice(0,12);
    numericKeys.forEach((a,i)=>numericKeys.slice(i+1).forEach(b=>{
      const pairs=filtered.map(r=>[Number(String(r.raw?.[a]??"").replace(/[$,%\\s,]/g,"")),Number(String(r.raw?.[b]??"").replace(/[$,%\\s,]/g,""))] as [number,number]).filter((pair,i)=>{const ra=filtered[i]?.raw?.[a],rb=filtered[i]?.raw?.[b];return ra!==null&&ra!==undefined&&String(ra).trim()!==""&&rb!==null&&rb!==undefined&&String(rb).trim()!==""&&Number.isFinite(pair[0])&&Number.isFinite(pair[1]);});
      if(pairs.length<3)return;
      const mx=pairs.reduce((s,p)=>s+p[0],0)/pairs.length,my=pairs.reduce((s,p)=>s+p[1],0)/pairs.length;
      const numerator=pairs.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0);
      const dx=Math.sqrt(pairs.reduce((s,p)=>s+(p[0]-mx)**2,0)),dy=Math.sqrt(pairs.reduce((s,p)=>s+(p[1]-my)**2,0));
      correlations[a+" ↔ "+b]={pearson_r:dx&&dy?Number((numerator/(dx*dy)).toFixed(4)):null,pairs:pairs.length};
    }));
    const dimensionSummary:Record<string,any[]>={};
    (datasetProfile.dimensionColumns||[]).filter((key:string)=>!/(employee.?id|student.?id|patient.?id|customer.?id|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)/i.test(key)).slice(0,8).forEach((key:string)=>{
      const groups=new Map<string,{count:number,sum:number}>();
      filtered.forEach(r=>{const label=String(r.raw?.[key]??"Missing");const v=groups.get(label)||{count:0,sum:0};v.count++;v.sum+=datasetProfile.metric==="Record count"?1:(Number(r.raw?.[datasetProfile.metric]??0)||0);groups.set(label,v);});
      dimensionSummary[key]=[...groups.entries()].map(([name,v])=>({name,records:v.count,metric_sum:Number(v.sum.toFixed(2))})).sort((a,b)=>b.metric_sum-a.metric_sum).slice(0,30);
    });
    return {
      records:filtered.length,
      distinct_dates:new Set(filtered.filter(r=>r.date.getTime()>0).map(r=>r.date.toISOString().slice(0,10))).size,
      distinct_dimensions:Object.fromEntries((datasetProfile.dimensionColumns||[]).map((key:string)=>[key,new Set(filtered.map(r=>String(r.raw?.[key]??"Missing"))).size])),
      date_min:filtered.some(r=>r.date.getTime()>0)?Math.min(...filtered.filter(r=>r.date.getTime()>0).map(r=>r.date.getTime())):null,
      date_max:filtered.some(r=>r.date.getTime()>0)?Math.max(...filtered.filter(r=>r.date.getTime()>0).map(r=>r.date.getTime())):null,
      distinct_orders:datasetProfile.orderIdColumn?new Set(filtered.map(r=>r.id)).size:null,
      distinct_customers:datasetProfile.headers?.some((k:string)=>/(customer|client|buyer)/i.test(k))?new Set(filtered.map(r=>r.customer)).size:null,
      distinct_products:datasetProfile.headers?.some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))?new Set(filtered.map(r=>r.product)).size:null,
      total_sales:Number(filtered.reduce((a,r)=>a+r.sales,0).toFixed(2)),
      total_units:datasetProfile.headers?.some((k:string)=>/(^|_)(quantity|qty|units|units_sold|item_quantity)(_|$)/i.test(k))?filtered.reduce((a,r)=>a+r.qty,0):null,
      total_cost:Number(filtered.reduce((a,r)=>a+r.cost,0).toFixed(2)),
      dataset_profile:datasetProfile,numeric_summary:numericSummary,dimension_summary:dimensionSummary,correlations,
      change_investigation:investigation?{periodDays:investigation.periodDays,metric:investigation.metric,groupBy:investigation.groupBy,previous:investigation.previous,current:investigation.current,change:investigation.change,changePercent:investigation.changePercent,drivers:investigation.drivers.slice(0,5),method:investigation.method}:null,
      groups:{category:datasetProfile.dimensionColumns?.length?summarize("category"):[],product:datasetProfile.headers?.some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))?summarize("product"):[],customer:datasetProfile.headers?.some((k:string)=>/(customer|client|buyer)/i.test(k))?summarize("customer"):[],city:datasetProfile.headers?.some((k:string)=>/(city|location|country)/i.test(k))?summarize("city"):[],month:datasetProfile.dateColumn?summarize("month"):[]}
    };
  },[filtered,datasetProfile]);

  async function clearChatHistory() {
    if(!confirm("Clear your saved PULSE conversation from this account and this browser?"))return;
    try {
      const response=await fetch("/api/chat/history",{method:"DELETE",credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Could not clear conversation history.");
      setChatHistory([]);
      const userId=authSession?.user?.id;
      if(userId){try{localStorage.removeItem("pulse-chat-history-v1:"+userId);}catch{}}
      setNotice("Conversation history cleared from your PULSE account.");
    } catch(error:any) {
      setNotice(error.message||"Could not clear conversation history.");
    }
  }

  async function askPulse(question?:string) {
    const q=(question??chatInput).trim(); if(!q||chatBusy) return;
    const conversationId=activeChatId||"legacy";
    const threadMessages=chatHistory.filter((m:any)=>(m.conversationId||"legacy")===conversationId);
    const datasetThreadMessages=threadMessages.filter((m:any)=>m.datasetName===dataset);
    const previousUser=[...datasetThreadMessages].reverse().find(m=>m.role==="user");
    const previousAssistant=[...datasetThreadMessages].reverse().find(m=>m.role==="assistant");
    if(previousUser?.content===q&&(previousAssistant?.chart||previousAssistant?.charts?.length)){
      setChatInput("");
      setChatHistory(prev=>[...prev,{id:"msg-"+Date.now(),role:"assistant",content:"This exact chart request was already added to your dashboard. Change the question or filters if you want a different result.",createdAt:new Date().toISOString(),conversationId,datasetName:dataset}]);
      return;
    }
    const userMsg={id:"msg-"+Date.now()+"-"+Math.random().toString(36).slice(2),role:"user",content:q,createdAt:new Date().toISOString(),conversationId,datasetName:dataset};
    setChatHistory(prev=>[...prev,userMsg]);setChatInput("");setChatBusy(true);
    try {
      const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        question:q,rows:[],profile:datasetProfile,semanticModel,savedAnalyses:savedAnalyses.slice(0,10),
        analysis:chatAnalysis,dataset,history:datasetThreadMessages.slice(-8).map(m=>({role:m.role,content:m.content}))
      })});
      const data=await response.json(); if(!response.ok) throw new Error(data.error||"The assistant could not answer this question.");
      const assistantMsg={id:"msg-"+(Date.now()+1)+"-"+Math.random().toString(36).slice(2),role:"assistant",content:data.answer,createdAt:new Date().toISOString(),conversationId,datasetName:dataset,chart:data.chart||null,charts:data.charts||null,insight:data.insight||"",evidence:data.evidence||null};
      setChatHistory(prev=>[...prev,assistantMsg]);
    } catch(e:any) {
      setChatHistory(prev=>[...prev,{id:"msg-"+(Date.now()+2),role:"assistant",content:e.message||"Something went wrong.",createdAt:new Date().toISOString(),conversationId,datasetName:dataset}]);
    } finally {setChatBusy(false);}
  }

  async function restoreDatasetVersion(version:number) {
    if(!version||restoringVersion)return;
    setRestoringVersion(true);
    try {
      const response=await fetch("/api/datasets?version="+encodeURIComponent(String(version)),{credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok||!data.dataset)throw new Error(data.error||"That dataset version could not be restored.");
      const saved=data.dataset;
      const profile=profileDataset(saved.records,saved.fileName||saved.name);
      const restoredRows=saved.records.map((row:any,i:number)=>normalizeRow(row,i,profile.metric)).filter(Boolean) as Order[];
      if(!restoredRows.length)throw new Error("This saved dataset version has no readable rows.");
      profile.rowCount=restoredRows.length;
      setDatasetProfile(profile);setRows(restoredRows);setDataset(saved.name||saved.fileName||"Saved dataset");
      setDatasetVersions(Array.isArray(saved.versions)?saved.versions:[]);
      setDatasetVersion(Number(saved.version)||version);
      setRange("All time");setCategory("All categories");setStatusFilter("All statuses");setSearch("");
      setNotice("Restored dataset version "+saved.version+" with "+restoredRows.length.toLocaleString()+" records.");
    } catch(error:any) {
      setNotice(error.message||"Could not restore this dataset version.");
    } finally {
      setRestoringVersion(false);
    }
  }

  function exportCleanedCopy() {
    const headers=datasetProfile.headers?.length?datasetProfile.headers:[];
    if(!cleaningField||!headers.includes(cleaningField)){setNotice("Choose a valid field before exporting.");return;}
    const cleaned=rows.map(row=>{
      const raw={...(row.raw||{})};
      const original=raw[cleaningField];
      if(original!==null&&original!==undefined){
        const value=String(original);
        if(cleaningAction==="trim")raw[cleaningField]=value.trim();
        if(cleaningAction==="blank-to-missing"&&value.trim()==="")raw[cleaningField]=null;
      }
      return raw;
    });
    const csv=[headers.map((v:string)=>'"'+String(v).replace(/"/g,'""')+'"').join(","),...cleaned.map(raw=>headers.map((h:string)=>'"'+String(raw[h]??"").replace(/"/g,'""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="insightpeer_cleaned_copy.csv";a.click();URL.revokeObjectURL(url);
    setNotice("Exported an approved cleaned copy. Your original uploaded dataset was not changed.");
  }

  function exportRows() {
    const headers=datasetProfile.headers?.length?datasetProfile.headers:["id","date","category","metric"];
    const csv=[headers.map((v:string)=>'"'+String(v).replace(/"/g,'""')+'"').join(","),...filtered.map(r=>headers.map((h:string)=>'"'+String(r.raw?.[h]??"").replace(/"/g,'""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="pulse_filtered_dataset.csv";a.click();URL.revokeObjectURL(url);
  }

  async function deleteAnalysisSnapshot(snapshotId:string) {
    if(!confirm("Delete this saved analysis from your PULSE account?")) return;
    try {
      const response=await fetch("/api/analysis/snapshots/"+encodeURIComponent(snapshotId),{method:"DELETE",credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Could not delete this saved analysis.");
      setSavedAnalyses(prev=>prev.filter(item=>item.id!==snapshotId));
      setNotice("Saved analysis deleted from your account.");
    } catch(error:any) {
      setNotice(error.message||"Could not delete this saved analysis.");
    }
  }

  async function saveAnalysisSnapshot() {
    if(savingAnalysis) return;
    setSavingAnalysis(true);
    const snapshot = {
      title: [dataset, range, category].filter(Boolean).join(" · ").slice(0,240),
      question: "Dashboard overview",
      dataset,
      savedAt: new Date().toISOString(),
      filters: { dateRange: range, category, status: statusFilter, search },
      semanticModel,
      profile: { kind: datasetProfile.kind, metric: primaryMetricLabel, dateColumn: datasetProfile.dateColumn, dimensionColumns: datasetProfile.dimensionColumns, rowCount: datasetProfile.rowCount },
      summary: {
        records: filtered.length,
        metricTotal: primaryMetricTotal,
        metricAverage: averagePrimaryMetric,
        distinctGroups: new Set(filtered.map(r => r.category)).size,
        dateStart: minDate?.getTime() > 0 ? minDate.toISOString() : null,
        dateEnd: maxDate?.getTime() > 0 ? maxDate.toISOString() : null
      }
    };
    try {
      const response = await fetch("/api/analysis/snapshots",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(snapshot)});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || "Could not save this analysis.");
      setSavedAnalyses(prev => [data.snapshot,...prev.filter(item=>item.id!==data.snapshot.id)].slice(0,50));
      setNotice(data.duplicate ? "This analysis was already saved moments ago. Kept the existing snapshot." : "Analysis saved to your PULSE account. You can access it after signing in on another device.");
    } catch(error:any) {
      setNotice(error.message || "Could not save this analysis to your account.");
    } finally {
      setSavingAnalysis(false);
    }
  }

  function toggleVoiceInput() {
    if(voiceListening) {
      speechRecognitionRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const SpeechRecognition=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SpeechRecognition) {
      setVoiceError("Voice input is not supported in this browser. Try the latest Chrome or Edge.");
      return;
    }
    try {
      setVoiceError("");
      const recognition=new SpeechRecognition();
      recognition.lang="en-US";
      recognition.continuous=false;
      recognition.interimResults=true;
      recognition.onstart=()=>setVoiceListening(true);
      recognition.onresult=(event:any)=>{
        let transcript="";
        for(let i=event.resultIndex;i<event.results.length;i++) if(event.results[i].isFinal) transcript+=event.results[i][0].transcript;
        if(transcript.trim()) setChatInput(prev=>(prev.trim()?prev.trim()+" ":"")+transcript.trim());
      };
      recognition.onerror=(event:any)=>{
        setVoiceError(event.error==="not-allowed"?"Allow microphone access in your browser to use voice input.":event.error==="no-speech"?"No speech was detected. Try again.":"Voice input stopped. Please try again.");
        setVoiceListening(false);
      };
      recognition.onend=()=>setVoiceListening(false);
      speechRecognitionRef.current=recognition;
      recognition.start();
    } catch {
      setVoiceListening(false);
      setVoiceError("Could not start the microphone. Check browser permissions and try again.");
    }
  }

  function saveCurrentView() {
    const name=savedViewName.trim();
    if(!name){setNotice("Give this saved view a name first.");return;}
    const view={id:"view-"+Date.now(),name,range,category,statusFilter,search,chartFilter,savedAt:new Date().toISOString()};
    setSavedViews(current=>[view,...current.filter(v=>v.name.toLowerCase()!==name.toLowerCase())].slice(0,20));
    setActiveSavedView(view.id);setSavedViewName("");setNotice('Saved view "'+name+'".');
  }
  function applySavedView(id:string) {
    const view=savedViews.find(v=>v.id===id);if(!view)return;
    setRange(view.range||"All time");setCategory(view.category||"All categories");setStatusFilter(view.statusFilter||"All statuses");setSearch(view.search||"");setChartFilter(view.chartFilter||null);setActiveSavedView(id);
  }
  function deleteSavedView(id:string) { setSavedViews(current=>current.filter(v=>v.id!==id));if(activeSavedView===id)setActiveSavedView(""); }

  function exportAnalysisReport() {
    const report = {
      product: "InsightPeer Company Intelligence",
      exportedAt: new Date().toISOString(),
      dataset,
      filters: { dateRange: range, category, status: statusFilter, search },
      profile: datasetProfile,
      summary: {
        filteredRecords: filtered.length,
        primaryMeasure: primaryMetricLabel,
        primaryMeasureTotal: primaryMetricTotal,
        primaryMeasureAverage: averagePrimaryMetric,
        distinctCategories: new Set(filtered.map(r => r.category)).size,
        dateStart: minDate?.getTime() > 0 ? minDate.toISOString() : null,
        dateEnd: maxDate?.getTime() > 0 ? maxDate.toISOString() : null
      },
      conversations: chatHistory
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulse-analysis-report.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  if(authPending)return <main className="auth-loading"><div className="brand-name">InsightPeer</div><p>Checking your account…</p></main>;
  if(!authSession?.user)return <AuthScreen />;

  return <main className="shell">
    {welcomeOpen&&<div className="welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title"><button className="welcome-backdrop" aria-label="Close welcome message" onClick={()=>setWelcomeOpen(false)}/><section className="welcome-modal"><button className="welcome-close" aria-label="Close" onClick={()=>setWelcomeOpen(false)}><X size={18}/></button><div className="welcome-sparkle"><Sparkles size={25}/></div><div className="welcome-kicker">YOUR WORKSPACE IS READY</div><h1 id="welcome-title">Hey, {displayName}!</h1><p>I’m Ivy, your personal InsightPeer. I’ve got your data ready. What would you like to explore today?</p><button className="welcome-cta" onClick={()=>setWelcomeOpen(false)}>Let’s get started <ChevronRight size={16}/></button></section></div>}
    <aside className={sidebarOpen?"sidebar":"sidebar collapsed"}>
      <div className="brand"><div className="brand-mark"><Activity size={19}/></div>{sidebarOpen&&<div><div className="brand-name">InsightPeer</div><div className="brand-sub">YOUR DATA WORKSPACE</div></div>}</div>
      <div className="workspace-switch"><div className="workspace-avatar">P</div>{sidebarOpen&&<><div className="workspace-copy"><b>{workspaceName}</b><small>Private workspace</small></div><ChevronDown size={15}/></>}</div>
      {nav.map((item,i)=><div key={item.label}>{item.section&&sidebarOpen&&<div className="nav-section">{item.section}</div>}<button className={"nav-item "+(active===item.key?"active":"")} onClick={()=>{setActive(item.key);if(item.key==="Ask Ivy")setChatOpen(false);}} title={item.label}><item.icon size={17}/>{sidebarOpen&&<span>{item.label}</span>}{sidebarOpen&&active===item.label&&<span className="nav-dot"/>}</button></div>)}
      <div className="sidebar-bottom"><button className="nav-item"><Settings2 size={17}/>{sidebarOpen&&"Settings"}</button><button className="nav-item"><LifeBuoy size={17}/>{sidebarOpen&&"Help & support"}</button><div className="profile"><div className="profile-avatar">{String(displayName||"T").slice(0,1).toUpperCase()}</div>{sidebarOpen&&<div style={{minWidth:0,flex:1}}><b>{displayName}</b><small>{authSession?.user?.email}</small></div>}<button className="icon-btn" title="Sign out" onClick={()=>authClient.signOut()}><LogOut size={15}/></button></div></div>
    </aside>
    <section className="main-area">
      <header className="topbar">
        <div className="top-left"><button className="icon-btn" onClick={()=>setSidebarOpen(!sidebarOpen)}><PanelLeftClose size={18}/></button><span className="crumb">Workspace</span><ChevronRight size={14}/><b>{nav.find(item=>item.key===active)?.label||active}</b></div>
        <div className="top-actions"><div className="searchbox"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search this dataset..."/><kbd>⌘ K</kbd></div><button className="chat-launch" onClick={startNewChat}><Bot size={16}/> Ask Ivy</button><div className="top-menu-wrap"><button className={"icon-btn top-icon-button "+(notificationsOpen?"menu-active":"")} aria-label="Notifications" aria-expanded={notificationsOpen} title="Notifications" onClick={()=>{setNotificationsOpen(v=>!v);setAccountMenuOpen(false);}}><Bell size={17}/><i/></button>{notificationsOpen&&<div className="top-popover notification-popover"><div className="top-popover-title">Notifications</div><div className="empty-notifications"><Bell size={19}/><b>You are all caught up</b><span>There are no new notifications.</span></div></div>}</div><div className="top-menu-wrap"><button className={"avatar-small "+(accountMenuOpen?"menu-active":"")} aria-label="Account menu" aria-expanded={accountMenuOpen} title="Account menu" onClick={()=>{setAccountMenuOpen(v=>!v);setNotificationsOpen(false);}}>{String(displayName||"T").slice(0,1).toUpperCase()}</button>{accountMenuOpen&&<div className="top-popover account-popover"><div className="account-popover-user"><div className="profile-avatar">{String(authSession?.user?.name||authSession?.user?.email||"P").slice(0,1).toUpperCase()}</div><div><b>{displayName}</b><span>{authSession?.user?.email}</span></div></div><div className="top-popover-divider"/><div className="account-menu-note">Signed in to your private InsightPeer workspace.</div><button className="account-menu-item danger" onClick={async()=>{setAccountMenuOpen(false);await authClient.signOut();window.location.assign("/");}}><LogOut size={15}/> Sign out</button></div>}</div></div>
      </header>
      <div className="content">
        <div className="page-heading">
          <div><div className="eyebrow"><span className="live-dot"/> {datasetProfile.kind.toUpperCase()} <span className="eyebrow-divider">/</span> {dataset}</div><h1>{active==="Overview"?"Your data, understood.":(nav.find(item=>item.key===active)?.label||active)}</h1><p>{({"Overview":"A clear summary of your dataset, performance, and the main things worth noticing.","Investigate":"Move from a high-level change to the exact groups, fields, and records behind it.","Ask Ivy":"Ask questions about your data and review Ivy’s evidence-backed answers.","Forecast":"Review a tested baseline projection from the historical pattern in your data.","Alerts":"Set up and review conditions that deserve your attention.","Workspaces":"Organize the datasets and analysis work in your private workspace.","Settings":"Manage your InsightPeer account and workspace preferences.","Trends & metrics":"See how your selected measure changes over time and compare reporting periods.","Groups & segments":"Compare stores and other groups to see where the measure is highest and lowest.","Measures & fields":"Inspect numeric columns, their distributions, unusual values, and relationships.","Dimensions":"Explore the categories and groups that describe your records.","Explore data":"Search, filter, inspect, and export the original rows in your dataset.","Scenario analysis":"Test a hypothetical change to the selected measure. This is not a forecast.","Reports":"Review the dataset profile, quality checks, and current analysis scope."} as Record<string,string>)[active]}</p></div>
          <div className="heading-actions">{datasetVersions.length>0&&<label className="dataset-version-picker">Version <select aria-label="Restore dataset version" value={datasetVersion??""} disabled={restoringVersion} onChange={e=>restoreDatasetVersion(Number(e.target.value))}>{datasetVersions.map(v=><option key={v.version} value={v.version}>v{v.version} · {Number(v.rowCount).toLocaleString()} rows</option>)}</select></label>}<button className="secondary-btn" onClick={()=>fileRef.current?.click()}><Upload size={15}/> Upload data</button><button className="secondary-btn" disabled={uploadingFiles} onClick={async()=>{const r=await fetch("/api/datasets?list=1",{credentials:"same-origin"});const d=await r.json();setDatasetLibrary(Array.isArray(d.datasets)?d.datasets:[]);setLibraryOpen(true);}}><Boxes size={15}/> Datasets ({datasetLibrary.length})</button><input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.json" multiple hidden onChange={e=>handleUpload(e.target.files)}/><button className="secondary-btn" onClick={saveAnalysisSnapshot} disabled={savingAnalysis}><Bookmark size={15}/> {savingAnalysis?"Saving…":"Save analysis"}</button><button className="secondary-btn" onClick={exportAnalysisReport}><FileSpreadsheet size={15}/> Save report</button><button className="primary-btn" onClick={exportRows}><Download size={15}/> Export view</button></div>
        </div>
        {active==="Overview"&&<section className="panel" style={{marginTop:16,padding:"22px 24px",display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:18,alignItems:"center",background:"linear-gradient(110deg,#ffffff 0%,#f3f5ff 100%)",border:"1px solid #dfe5f1"}}><div><div className="panel-kicker" style={{color:"#8176bb"}}>YOUR AI DATA PARTNER</div><h2 style={{fontSize:22,color:"#29384d",margin:"5px 0 6px"}}>Ask Ivy about your data.</h2><p style={{fontSize:13,color:"#738198",margin:0}}>Get a clear answer, investigate a change, or create a chart using your current dataset.</p><div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}><input aria-label="Ask Ivy a question" value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();setChatOpen(true);}}} placeholder="What would you like to understand?" style={{flex:"1 1 280px",maxWidth:620,padding:"12px 14px",fontSize:14}}/><button className="primary-btn" onClick={()=>setChatOpen(true)}><Bot size={15}/> Ask Ivy</button></div></div><div style={{width:58,height:58,borderRadius:18,background:"#e9e6fb",display:"grid",placeItems:"center",color:"#8176bb"}}><Bot size={28}/></div></section>}
        {active==="Overview"&&<div className="panel" style={{marginTop:14,padding:"13px 18px",fontSize:15,fontWeight:600,color:"#263448"}}>Hi {displayName}, let’s work together.</div>}
        {uploadingFiles&&<div className="notice" aria-live="polite"><div style={{width:"100%"}}><b>Uploading {uploadProgress.file}</b><div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginTop:5}}><span>File {uploadProgress.current} of {uploadProgress.total}</span><span>{uploadProgress.percent}%</span></div><div style={{height:6,background:"rgba(55,70,95,.12)",borderRadius:99,overflow:"hidden",marginTop:7}}><div style={{height:"100%",width:uploadProgress.percent+"%",background:"#8d82cf"}}/></div></div></div>}
        {uploadErrors.length>0&&<div className="notice" role="alert"><div><b>Some files were skipped</b>{uploadErrors.map((error,i)=><div key={i} style={{fontSize:12,marginTop:5}}>{error}</div>)}</div><button onClick={()=>setUploadErrors([])} aria-label="Dismiss upload errors"><X size={14}/></button></div>}
        {outlierReviewOpen&&anomalySignals&&<div role="dialog" aria-modal="true" aria-label="Review unusual records" style={{position:"fixed",inset:0,zIndex:1100,background:"rgba(24,35,52,.48)",display:"grid",placeItems:"center",padding:18}}><section className="panel" style={{width:"min(1040px,100%)",maxHeight:"88vh",overflow:"auto",padding:22,background:"#fff"}}><div style={{display:"flex",justifyContent:"space-between"}}><div><div className="panel-kicker">STATISTICAL REVIEW</div><h2>Unusual {anomalySignals.field} records</h2><p>Flagged by the 1.5×IQR rule. Outliers are review signals, not confirmed errors.</p></div><button className="icon-btn" onClick={()=>setOutlierReviewOpen(false)} aria-label="Close"><X size={18}/></button></div><p style={{fontSize:12,margin:"12px 0"}}>Records checked: {anomalySignals.valid} · Lower fence: {Number(anomalySignals.lower).toFixed(2)} · Upper fence: {Number(anomalySignals.upper).toFixed(2)} · Median: {Number(anomalySignals.median).toFixed(2)}</p><div className="table-wrap"><table><thead><tr><th>Record</th><th>{datasetProfile.dateColumn||"Date"}</th><th>{anomalySignals.field}</th><th>Beyond fence</th><th>Difference from median</th><th>Decision</th></tr></thead><tbody>{anomalySignals.examples.map((item:any,i:number)=>{const key=item.row.id||String(i);const d=datasetProfile.dateColumn?item.row.raw?.[datasetProfile.dateColumn]:item.row.date;const dist=item.value<anomalySignals.lower?anomalySignals.lower-item.value:item.value-anomalySignals.upper;const decision=outlierDecisions[key];return <tr key={key}><td>{item.row.id||"Row "+(i+1)}</td><td>{d instanceof Date?d.toLocaleDateString():String(d??"Not available")}</td><td>{Number(item.value).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Number(dist).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Math.abs(item.value-anomalySignals.median).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td><div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{["keep","investigate","exclude"].map(action=><button key={action} aria-pressed={decision===action} className={decision===action?"primary-btn":"secondary-btn"} onClick={()=>{if(decision===action){setOutlierDecisions(prev=>{const next={...prev};delete next[key];return next;});return;}setOutlierDecisions(prev=>({...prev,[key]:action}));if(action==="investigate"){setRange("All time");setCategory("All categories");setStatusFilter("All statuses");setChartFilter(null);setSearch(String(item.row.id||""));setInvestigateTab("Explore data");setActive("Investigate");setOutlierReviewOpen(false);}}}>{action}</button>)}</div>{decision&&<small>Marked: {decision}</small>}</td></tr>})}</tbody></table></div><p style={{fontSize:11,color:"#8a94a4",marginTop:12}}>Keep and Exclude are session-only review labels and can be toggled off by clicking the selected option again. They do not modify source data or remove records from calculations. Investigate opens Investigate → Explore data, clears other filters, and searches for that exact record.</p><button className="primary-btn" onClick={()=>setOutlierReviewOpen(false)}>Done</button></section></div>}
        {libraryOpen&&<div role="dialog" aria-modal="true" aria-label="Dataset library" style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(35,48,70,.25)",display:"grid",placeItems:"center",padding:20}}><section className="panel" style={{width:"min(720px,100%)",maxHeight:"80vh",overflow:"auto",padding:24,borderRadius:18}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><div className="eyebrow">WORKSPACE LIBRARY</div><h2>Your datasets</h2></div><button className="icon-btn" onClick={()=>setLibraryOpen(false)} aria-label="Close"><X size={18}/></button></div><p style={{color:"var(--muted)"}}>Saved datasets in your private workspace.</p>{datasetLibrary.length?datasetLibrary.map((item:any)=><div key={item.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:12,borderTop:"1px solid var(--border)"}}><div><b>{item.name}</b><div style={{fontSize:12,color:"var(--muted)"}}>{Number(item.rowCount).toLocaleString()} rows · {(item.columns||[]).length} columns · v{item.version||1}</div></div><div style={{display:"flex",gap:8}}><button className="secondary-btn" onClick={async()=>{const r=await fetch("/api/datasets?datasetId="+encodeURIComponent(item.id),{credentials:"same-origin"});const d=await r.json();if(r.ok&&d.dataset){const p=profileDataset(d.dataset.records,d.dataset.fileName||d.dataset.name);const rows=d.dataset.records.map((row:any,j:number)=>normalizeRow(row,j,p.metric,p.dateColumn)).filter(Boolean) as Order[];p.rowCount=rows.length;setDatasetProfile(p);setRows(rows);setDataset(d.dataset.name||d.dataset.fileName);setSavedDatasetId(item.id);setDatasetVersions(d.dataset.versions||[]);setDatasetVersion(Number(d.dataset.version)||null);setLibraryOpen(false);setNotice("Opened "+d.dataset.name+".");}else setNotice(d.error||"Could not open dataset.");}}>Open</button><button className="icon-btn" aria-label={"Delete "+item.name} onClick={async()=>{if(!window.confirm("Delete "+item.name+" and its saved versions?"))return;const r=await fetch("/api/datasets?datasetId="+encodeURIComponent(item.id),{method:"DELETE",credentials:"same-origin"});const d=await r.json();if(r.ok){setDatasetLibrary(prev=>prev.filter(x=>x.id!==item.id));if(savedDatasetId===item.id)setSavedDatasetId(null);}else setNotice(d.error||"Could not delete dataset.");}}><Trash2 size={15}/></button></div></div>):<p>No saved datasets yet.</p>}</section></div>}
        {chartFilter&&<div className="panel" style={{marginTop:12,padding:"10px 14px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}><span style={{fontSize:12,color:"#6d67a5"}}>Chart filter · {chartFilter.field}: <b>{chartFilter.value}</b></span><button className="secondary-btn compact" onClick={()=>setChartFilter(null)}>Clear chart filter</button></div>}{notice&&<div className="notice"><span>{notice}</span><button onClick={()=>setNotice("")} aria-label="Dismiss notification"><X size={14}/></button></div>}
        {active==="Ask Ivy"&&<section className="page-workspace" style={{display:"grid",gridTemplateColumns:"minmax(220px,280px) minmax(0,1fr)",gap:18,marginTop:22,minHeight:620}}>
          <aside className="panel" style={{padding:18,alignSelf:"start"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><div><div className="panel-kicker">YOUR CONVERSATIONS</div><h2 style={{fontSize:17,margin:"5px 0"}}>Chat history</h2></div><button className="secondary-btn compact" onClick={startNewChat}><Plus size={14}/> New</button></div>
            <div style={{display:"grid",gap:6,marginTop:14}}>{conversations.length===0?<p style={{fontSize:12,color:"var(--muted)"}}>Your conversations will appear here.</p>:conversations.map((c:any)=><button key={c.id} onClick={()=>openConversation(c.id)} className="secondary-btn" style={{justifyContent:"flex-start",textAlign:"left",whiteSpace:"normal",background:c.id===activeChatId?"#f0effb":"#fff",borderColor:c.id===activeChatId?"#c9c2ed":"var(--border)"}}>{c.title}</button>)}</div>
            <div className="panel-kicker" style={{marginTop:24}}>SAVED ANALYSES</div><p style={{fontSize:12,color:"var(--muted)"}}>{savedAnalyses.length} saved to your account</p>
            {savedAnalyses.slice(0,4).map((item:any)=><div key={item.id} style={{padding:"9px 0",borderTop:"1px solid var(--border)",fontSize:12}}><b>{item.title||item.dataset||"Saved analysis"}</b><div style={{color:"var(--muted)",marginTop:3}}>{item.summary?.records??"—"} records</div></div>)}
          </aside>
          <section className="panel" style={{padding:0,display:"flex",flexDirection:"column",minHeight:620,overflow:"hidden"}}>
            <div style={{padding:"18px 22px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",gap:12}}><div className="chat-brand-icon"><Bot size={19}/></div><div><b>Ivy</b><div style={{fontSize:11,color:"var(--muted)"}}>Your personal InsightPeer · {dataset}</div></div><span className="chart-type-label" style={{marginLeft:"auto"}}>{rows.length.toLocaleString()} records in context</span></div>
            <div style={{padding:22,display:"grid",gap:14,flex:1,alignContent:"start",overflowY:"auto",minHeight:350}}>
              {activeChatHistory.length===0&&<div className="chat-welcome" style={{maxWidth:680,margin:"24px auto"}}><div className="chat-welcome-icon"><Sparkles size={23}/></div><h3>Hey, <strong>{displayName}! I’m Ivy, your personal InsightPeer.</strong></h3><p>I’ve got your data ready. What would you like to explore today?</p><div className="prompt-chips">{(isRetailDataset?["Which category drives the most sales?","Show monthly sales trend","Compare sales by city","Which products need attention?"]:["Summarize this dataset","Which groups have the highest average "+primaryMetricLabel+"?","Find missing values and outliers"]).map(q=><button key={q} onClick={()=>askPulse(q)}>{q}<ChevronRight size={13}/></button>)}</div></div>}
              {activeChatHistory.map((m:any)=><article key={m.id} className={"chat-message "+m.role}><div className="message-avatar">{m.role==="assistant"?<Bot size={15}/>:<span>You</span>}</div><div className="message-body"><div className="message-role">{m.role==="assistant"?"IVY":"YOU"}</div><p>{m.content}</p>{m.evidence&&<details className="message-evidence"><summary>How Ivy calculated this</summary><div className="message-evidence-content"><p>Based on {Number(m.evidence.recordsConsidered||0).toLocaleString()} records from {m.evidence.dataset||dataset}.</p>{m.evidence.metric?.sourceColumn&&<p>Source field: {m.evidence.metric.sourceColumn} · {m.evidence.metric.aggregation}</p>}</div></details>}</div></article>)}
              {chatBusy&&<div className="chat-message assistant"><div className="message-avatar"><Bot size={15}/></div><div className="typing"><i/><i/><i/></div></div>}
            </div>
            <div style={{padding:16,borderTop:"1px solid var(--border)"}}><textarea value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();askPulse();}}} placeholder="Ask Ivy anything about your dataset..." rows={3} style={{width:"100%",resize:"vertical"}}/><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:9}}><span style={{fontSize:11,color:"var(--muted)"}}>Enter to send · Shift + Enter for a new line</span><button className="primary-btn" disabled={!chatInput.trim()||chatBusy} onClick={()=>askPulse()}><Send size={15}/> {chatBusy?"Thinking…":"Send to Ivy"}</button></div></div>
          </section>
        </section>}
        {active!=="Overview"&&<section className="page-workspace" style={{display:"grid",gap:18,marginTop:22}}>
          {(active==="Trends & metrics"||active==="Groups & segments"||active==="Measures & fields"||active==="Dimensions"||active==="Explore data")&&<AnalyticalWorkspace active={active} rows={rows} profile={datasetProfile} filtered={filtered} onCrossFilter={(field:string,value:string)=>setChartFilter({field,value})}/>}{active==="Scenario analysis"&&<div style={{display:"grid",gap:18}}>
            <div className="panel" style={{padding:24}}><div className="panel-kicker">SCENARIO ANALYSIS</div><h2>{primaryMetricLabel} sensitivity</h2><p>Apply a hypothetical percentage change to the current aggregate. This is a simple scenario, not a forecast.</p><label style={{display:"block",margin:"22px 0 8px"}}>Assumed change: {whatIf}%</label><input type="range" min="-50" max="100" step="1" value={whatIf} onChange={e=>setWhatIf(Number(e.target.value))} style={{width:"100%"}}/><div className="kpi-grid" style={{marginTop:18,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,260px),1fr))",gap:18}}><div style={{minWidth:0,padding:18,border:"1px solid #dce5f1",borderRadius:16,background:"#f7f9fd"}}><span style={{fontSize:12,color:"var(--muted)"}}>Current · {primaryMetricLabel}</span><div style={{fontSize:"clamp(20px,2.2vw,30px)",fontWeight:750,letterSpacing:"-.03em",lineHeight:1.25,overflowWrap:"anywhere",marginTop:8}}>{primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})}</div><p style={{fontSize:11,color:"var(--muted)",margin:"6px 0 0"}}>From the filtered uploaded records</p></div><div style={{minWidth:0,padding:18,border:"1px solid #dce5f1",borderRadius:16,background:"#f1f7ff"}}><span style={{fontSize:12,color:"var(--muted)"}}>Scenario · {primaryMetricLabel}</span><div style={{fontSize:"clamp(20px,2.2vw,30px)",fontWeight:750,letterSpacing:"-.03em",lineHeight:1.25,overflowWrap:"anywhere",marginTop:8}}>{(primaryMetricTotal*(1+whatIf/100)).toLocaleString(undefined,{maximumFractionDigits:2})}</div><p style={{fontSize:11,color:"var(--muted)",margin:"6px 0 0"}}>If the measure changes by {whatIf}%</p></div></div><p style={{marginTop:18}}>Estimated difference: <b>{(primaryMetricTotal*whatIf/100).toLocaleString(undefined,{maximumFractionDigits:2})}</b>. This does not model behavioral changes or external factors.</p></div>
            <div className="panel" style={{padding:24}}><div className="panel-kicker">IVY FORECAST · BACKTESTED BASELINE</div><h2>What might happen next?</h2><p>Forecast the selected measure from its historical time pattern. The model holds recent data aside to test its accuracy before projecting forward.</p><div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"16px 0"}}><label style={{display:"grid",gap:5,fontSize:12}}>Time bucket<select value={forecastGranularity} onChange={e=>setForecastGranularity(e.target.value as "month"|"day")}><option value="month">Monthly</option><option value="day">Daily</option></select></label><label style={{display:"grid",gap:5,fontSize:12}}>Forecast horizon<select value={forecastHorizon} onChange={e=>setForecastHorizon(Number(e.target.value))}><option value={3}>3 periods</option><option value={6}>6 periods</option><option value={12}>12 periods</option></select></label></div>
            {!forecastResult.ready?<p style={{fontSize:13,color:"#aeb3c2",padding:"14px 0"}}>{forecastResult.reason} Available buckets: {forecastResult.bucketCount||0}.</p>:<><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",marginTop:12}}><Kpi title="Backtest MAE" value={forecastResult.mae.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Average absolute error" icon={Target} tint="violet" spark={[]}/><Kpi title="Backtest MAPE" value={forecastResult.mape===null?"—":forecastResult.mape.toFixed(1)+"%"} change="" positive={false} note="Average percentage error" icon={Activity} tint="mint" spark={[]}/><Kpi title="History used" value={forecastResult.bucketCount.toLocaleString()} change="" positive={false} note={forecastResult.trainingBuckets+" train · "+forecastResult.holdoutBuckets+" holdout"} icon={CalendarDays} tint="amber" spark={[]}/></div><div style={{height:280,marginTop:18}}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={[...forecastResult.backtest.map((p:any)=>({period:new Date(p.date).toLocaleDateString(undefined,forecastGranularity==="day"?{month:"short",day:"numeric"}:{month:"short",year:"2-digit"}),actual:p.actual,forecast:p.predicted,lower:p.predicted,upper:p.predicted})),...forecastResult.forecast.map((p:any)=>({period:new Date(p.date).toLocaleDateString(undefined,{month:"short",year:"2-digit"}),actual:null,forecast:p.value,lower:p.lower,upper:p.upper}))]}><CartesianGrid stroke="#292B38" vertical={false}/><XAxis dataKey="period" tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false}/><YAxis tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:"#ffffff",border:"1px solid #dce3ee",borderRadius:12,color:"#263448",boxShadow:"0 8px 24px rgba(39,57,83,.10)"}}/><Line dataKey="actual" name="Actual (holdout)" stroke="#9B8AFB" strokeWidth={2} dot={{r:3}} connectNulls={false}/><Line dataKey="forecast" name="Baseline forecast" stroke="#64C7B5" strokeWidth={2} strokeDasharray="5 4" dot={{r:3}}/></ComposedChart></ResponsiveContainer></div><h3 style={{marginTop:20}}>Forecast periods</h3><div className="table-wrap"><table><thead><tr><th>Period</th><th>Forecast</th><th>Lower estimate</th><th>Upper estimate</th></tr></thead><tbody>{forecastResult.forecast.map((p:any)=><tr key={p.date}><td>{new Date(p.date).toLocaleDateString(undefined,forecastGranularity==="day"?{month:"long",day:"numeric",year:"numeric"}:{month:"long",year:"numeric"})}</td><td>{p.value.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{p.lower.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{p.upper.toLocaleString(undefined,{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div><p style={{fontSize:11,color:"#9298aa",marginTop:12}}>{forecastResult.note} This baseline does not account for holidays, seasonality or external events.</p></>}</div>
          </div>}
          {active==="Automated insights"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">AUTOMATED INSIGHT DISCOVERY</div><h2>What stands out in this dataset?</h2><p>Here is a plain-English summary of the uploaded columns and the records currently selected. Findings below are calculated from those fields.</p><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",marginTop:18}}><Kpi title="Records analyzed" value={insightSummary.records.toLocaleString()} change="" positive={false} note="After current filters" icon={FileSpreadsheet} tint="blue" spark={[]}/><Kpi title="Fields detected" value={insightSummary.fields.toLocaleString()} change="" positive={false} note={insightSummary.numeric+" numeric · "+insightSummary.dimensions+" categories"} icon={Database} tint="violet" spark={[]}/><Kpi title="Missing cells" value={insightSummary.missing.toLocaleString()} change="" positive={false} note={insightSummary.missingPercent.toFixed(1)+"% of visible cells"} icon={CircleHelp} tint="amber" spark={[]}/></div><div style={{padding:16,borderRadius:14,background:"#f4f7fc",marginTop:14}}><b>Dataset at a glance</b><p style={{margin:"6px 0 0",fontSize:13}}>The selected measure is <b>{insightSummary.metric}</b>. Across {insightSummary.valid.toLocaleString()} usable records, its total is <b>{insightSummary.total.toLocaleString(undefined,{maximumFractionDigits:2})}</b> and its average is <b>{insightSummary.average.toLocaleString(undefined,{maximumFractionDigits:2})}</b>. {insightSummary.dateField?"The date field is "+insightSummary.dateField+".":"No date field was detected, so time-based comparisons are unavailable."}</p></div>{automatedInsights.length?<div className="insight-list" style={{marginTop:18}}>{automatedInsights.map((item:any,i:number)=><article className="insight" key={item.type+"-"+i}><div className={"insight-number n"+(i%3)}><Sparkles size={15}/></div><div style={{minWidth:0,flex:1}}><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><b>{item.title}</b><span className="chart-type-label">{item.severity.toUpperCase()} PRIORITY</span></div><p>{item.summary}</p><details className="message-evidence"><summary>View evidence and limitations</summary><div className="message-evidence-content"><pre style={{whiteSpace:"pre-wrap",fontSize:10}}>{JSON.stringify(item.evidence,null,2)}</pre><p className="evidence-note">{item.caveat}</p></div></details></div></article>)}</div>:<div className="empty-state" style={{padding:28,marginTop:18}}><Sparkles size={22}/><b>No strong patterns detected yet</b><span>No strong statistical pattern crossed the review thresholds in this selection. The dataset summary above is still available. Try another measure or grouping field, or widen the filters to compare more records.</span></div>}</div>}
          {active==="Scenario analysis"&&<div className="panel" style={{padding:24,marginTop:18}}><div className="panel-kicker">BUSINESS SCENARIO SIMULATOR</div><h2>Test a business decision</h2><p>Adjust price, discounts, demand and unit costs to explore a hypothetical outcome. This is a scenario model, not a forecast.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:18,marginTop:20}}>{[
["Selling price",scenarioPrice,-30,50,setScenarioPrice],["Extra discount",scenarioDiscount,-20,30,setScenarioDiscount],["Unit cost",scenarioCost,-30,50,setScenarioCost],["Website traffic",scenarioTraffic,-50,100,setScenarioTraffic],["Conversion rate",scenarioConversion,-50,100,setScenarioConversion],["Return rate",scenarioReturns,-50,100,setScenarioReturns],["Marketing spend",scenarioMarketing,-50,150,setScenarioMarketing],["Shipping cost",scenarioShipping,-50,100,setScenarioShipping],["Other operating costs",scenarioOperating,-50,100,setScenarioOperating],["Available inventory",scenarioInventory,0,200,setScenarioInventory]
].map(([label,value,min,max,setter]:any)=><label key={label} style={{display:"grid",gap:7,fontSize:12,color:"#526783",fontWeight:600}}><span style={{display:"flex",justifyContent:"space-between",gap:8}}>{label}<b>{value}%</b></span><input aria-label={label+" change"} type="range" min={min} max={max} step={1} value={value} onChange={e=>setter(Number(e.target.value))} style={{width:"100%"}}/></label>)}</div><label style={{display:"grid",gap:7,maxWidth:360,marginTop:16,fontSize:12,color:"#526783",fontWeight:600}}>Revenue returned per $1 of extra marketing spend · {scenarioMarketingReturn.toFixed(1)}x<input type="range" min={0} max={8} step={0.1} value={scenarioMarketingReturn} onChange={e=>setScenarioMarketingReturn(Number(e.target.value))}/></label><p style={{fontSize:11,color:"#7d899b",marginTop:12}}>Traffic, conversion and returns are assumed changes. Marketing assumes a starting budget equal to 5% of revenue. Shipping and overhead are simplified assumptions when separate costs aren't in your file. Inventory limits the units the scenario can sell.</p><div className="kpi-grid" style={{marginTop:20,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:16}}><Kpi title={"Projected "+primaryMetricLabel} value={scenarioResult.projected.revenue.toLocaleString(undefined,{maximumFractionDigits:2})} change={(scenarioResult.changes.revenue>=0?"+":"")+scenarioResult.changes.revenue.toLocaleString(undefined,{maximumFractionDigits:2})} positive={scenarioResult.changes.revenue>=0} note="Estimated total after your changes" icon={TrendingUp} tint="blue" spark={[]}/><Kpi title="Projected units" value={scenarioResult.projected.units.toLocaleString(undefined,{maximumFractionDigits:1})} change={(scenarioResult.changes.units>=0?"+":"")+scenarioResult.changes.units.toLocaleString(undefined,{maximumFractionDigits:1})} positive={scenarioResult.changes.units>=0} note="Estimated items sold" icon={Boxes} tint="violet" spark={[]}/><Kpi title="Projected cost" value={scenarioResult.projected.cost===null?"Cost data needed":scenarioResult.projected.cost.toLocaleString(undefined,{maximumFractionDigits:2})} change={scenarioResult.changes.cost===null?"":scenarioResult.changes.cost.toLocaleString(undefined,{maximumFractionDigits:2})} positive={scenarioResult.changes.cost===null?false:scenarioResult.changes.cost<=0} note="Based on detected cost fields" icon={Wallet} tint="amber" spark={[]}/><Kpi title="Projected profit" value={scenarioResult.projected.profit===null?"Cost data needed":scenarioResult.projected.profit.toLocaleString(undefined,{maximumFractionDigits:2})} change={scenarioResult.changes.profit===null?"":scenarioResult.changes.profit.toLocaleString(undefined,{maximumFractionDigits:2})} positive={scenarioResult.changes.profit===null?false:scenarioResult.changes.profit>=0} note={scenarioResult.projected.margin===null?"Upload a cost field to estimate profit":"Estimated margin "+scenarioResult.projected.margin.toFixed(1)+"%"} icon={Activity} tint="mint" spark={[]}/></div><div style={{marginTop:16,fontSize:10,color:"var(--muted)"}}>{scenarioResult.limitations.map((item:string)=><p key={item}>• {item}</p>)}</div><button className="secondary-btn compact" onClick={()=>{setScenarioPrice(5);setScenarioCost(0);setScenarioDiscount(0);setScenarioElasticity(-1);setScenarioTraffic(0);setScenarioConversion(0);setScenarioReturns(0);setScenarioMarketing(0);setScenarioMarketingReturn(2);setScenarioShipping(0);setScenarioOperating(0);setScenarioInventory(100);}}>Reset assumptions</button></div>}
          {active==="Ask with SQL"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">IVY · NATURAL LANGUAGE SQL</div><h2>Ask a question about your saved dataset</h2><p>This is the technical query workspace. Ivy chat is for asking questions in everyday language and getting explanations. Here, you can inspect the read-only SQL behind a calculation and see the exact grouped results.</p><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}><span className="chart-type-label">Try: Compare average Weekly_Sales by Holiday_Flag</span><span className="chart-type-label">Try: Show total sales by Store</span><span className="chart-type-label">Try: Count records by Category</span></div><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:18}}><input aria-label="Ask a data question" value={sqlQuestion} onChange={e=>setSqlQuestion(e.target.value)} placeholder="Ask for an average, total, count, or comparison by a column" style={{flex:1,minWidth:240}}/><button className="primary-btn" disabled={sqlLoading||!savedDatasetId||!sqlQuestion.trim()} onClick={async()=>{setSqlLoading(true);setSqlError("");setSqlResult(null);try{const response=await fetch("/api/query",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({datasetId:savedDatasetId,question:sqlQuestion})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Query failed.");setSqlResult(data);}catch(error:any){setSqlError(error.message||"Query failed.");}finally{setSqlLoading(false);}}}>{sqlLoading?"Running…":"Run query"}</button></div>{!savedDatasetId&&<p style={{fontSize:12,color:"var(--muted)",marginTop:10}}>Upload a dataset first so Ivy can run the query against your saved workspace data.</p>}{sqlError&&<div className="notice" role="alert" style={{marginTop:14}}>{sqlError}</div>}{sqlResult&&<div style={{marginTop:20}}><div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><b>{sqlResult.question}</b><p style={{fontSize:12,color:"var(--muted)"}}>{sqlResult.note}</p></div><span className="chart-type-label">READ-ONLY QUERY</span></div><details className="message-evidence" style={{marginTop:12}} open><summary>View generated SQL</summary><pre style={{whiteSpace:"pre-wrap",fontSize:11,padding:12}}>{sqlResult.sqlPreview}</pre></details><div className="table-wrap" style={{marginTop:14}}><table><thead><tr><th>{sqlResult.plan.groupColumn||"Scope"}</th><th>{sqlResult.plan.label}</th><th>Records</th></tr></thead><tbody>{sqlResult.results.map((row:any,i:number)=><tr key={String(row.group)+"-"+i}><td>{row.group}</td><td>{Number(row.value).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Number(row.records).toLocaleString()}</td></tr>)}</tbody></table></div></div>}</div>}
          {active==="Data connectors"&&<div style={{display:"grid",gap:18}}>
            <div className="panel" style={{padding:"14px 18px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><b>Data workspace</b><p style={{fontSize:12,color:"var(--muted)",margin:"4px 0 0"}}>Manage source files, connections and relationships.</p></div><button className="secondary-btn" onClick={()=>setActive("Data model")}><GitMerge size={15}/> Open data model</button></div>
            <div className="panel" style={{padding:24}}>
              <div className="panel-kicker">DATA SOURCES</div>
              <h2>Connect your data</h2>
              <p>Choose a source to upload a file, browse connected storage, or see what is needed to connect a business system. Connection details are kept secure and are never shown back in the browser.</p>
              {connectorLoading&&<p>Checking connection status…</p>}
              {connectorError&&<div className="notice" role="alert">{connectorError}</div>}
              <div className="kpi-grid" style={{marginTop:18,gridTemplateColumns:"repeat(auto-fit,minmax(205px,1fr))"}}>
                {connectorCatalog.map((item:any)=>{
                  const fileSource=["csv","excel","json"].includes(item.id);
                  const ready=item.status==="available"||item.status==="connected";
                  const label=item.status==="requires_server_configuration"?"SETUP REQUIRED":item.status==="not_configured"?"SETUP REQUIRED":item.status.replaceAll("_"," ").toUpperCase();
                  return <button type="button" key={item.id} onClick={async()=>{
                    setSelectedConnector(item.id);setConnectorError("");
                    if(fileSource){fileRef.current?.click();return;}
                    if(item.id==="neon"){try{const r=await fetch("/api/datasets?list=1",{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to open workspace storage.");setDatasetLibrary(Array.isArray(d.datasets)?d.datasets:[]);setLibraryOpen(true);}catch(e:any){setConnectorError(e.message||"Unable to open workspace storage.");}return;}
                    if(item.id==="postgresql"){document.getElementById("postgres-import-panel")?.scrollIntoView({behavior:"smooth",block:"center"});}
                  }} className="kpi-card" style={{padding:16,textAlign:"left",cursor:"pointer",minWidth:0,width:"100%",minHeight:164,borderColor:selectedConnector===item.id?"#8798d3":undefined,background:selectedConnector===item.id?"#f5f6ff":"#fff",color:"inherit"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,minWidth:0}}>
                      <b style={{fontSize:15,lineHeight:1.35,minWidth:0,overflowWrap:"anywhere"}}>{item.label}</b>
                      <span className="chart-type-label" style={{flex:"0 1 auto",maxWidth:"48%",whiteSpace:"normal",overflowWrap:"anywhere",textAlign:"center",fontSize:9,lineHeight:1.25,background:ready?"#e7f5ef":item.status==="requires_server_configuration"?"#fff4df":"#f1f2f6",color:ready?"#287d66":item.status==="requires_server_configuration"?"#98671e":"#65738a"}}>{label}</span>
                    </div>
                    <p style={{fontSize:12,color:"var(--muted)",marginTop:10,lineHeight:1.5}}>{item.description}</p>
                    <span style={{fontSize:11,fontWeight:700,color:"#627bb5",marginTop:8,display:"block"}}>{fileSource?"Choose file to upload":item.id==="neon"?"Browse saved datasets":item.id==="postgresql"?"View connection setup":"View setup requirements"} <span aria-hidden="true">→</span></span>
                  </button>;
                })}
              </div>
              <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.json" multiple hidden onChange={e=>handleUpload(e.target.files)}/>
            </div>
            {selectedConnector&&<div className="panel" style={{padding:22}}>
              <div className="panel-kicker">SELECTED DATA SOURCE</div>
              {selectedConnector==="postgresql"?<><h2>Connect a PostgreSQL database</h2><p>PostgreSQL imports are currently read-only. A workspace owner needs to add the database connection on the server before tables can be browsed here. You do not need to enter a database password into this page.</p><ol style={{fontSize:13,color:"var(--muted)",lineHeight:1.8,paddingLeft:20}}><li>Open the InsightPeer project environment settings in Vercel.</li><li>Add <code>SOURCE_DATABASE_URL</code> using your PostgreSQL connection string.</li><li>Redeploy the application, then return here and refresh the page.</li></ol><p style={{fontSize:11,color:"var(--muted)"}}>Once configured, the table picker appears below. Imports are limited to 25,000 rows per table and create a saved snapshot.</p></>:selectedConnector==="mysql"?<><h2>MySQL connection</h2><p>MySQL is selectable, but its secure server-side adapter and credential storage have not been implemented. It cannot import data yet.</p></>:selectedConnector==="snowflake"?<><h2>Snowflake connection</h2><p>Snowflake is selectable, but its authentication, warehouse configuration and server-side adapter have not been implemented. It cannot import data yet.</p></>:selectedConnector==="google-sheets"?<><h2>Google Sheets connection</h2><p>Google sign-in, consent and the Sheets API integration have not been implemented. You can export a sheet as CSV and upload it above in the meantime.</p></>:selectedConnector==="s3"?<><h2>Amazon S3 connection</h2><p>AWS role or credential handling and the S3 file browser have not been implemented. You can download a supported file from S3 and upload it above in the meantime.</p></>:<><h2>Workspace storage</h2><p>Your saved datasets and versions are stored in your private InsightPeer workspace. Use the Datasets button to browse them.</p></>}
            </div>}
            {selectedConnector==="postgresql"&&<div id="postgres-import-panel" className="panel" style={{padding:24}}>
              <div className="panel-kicker">POSTGRESQL · TABLE IMPORT</div><h2>Import a table from your database</h2>
              {connectorInfo?.connected?<><p>Your database is connected. Choose a schema and table to import a read-only snapshot.</p><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:16}}><select aria-label="PostgreSQL schema" value={connectorSchema} onChange={e=>{setConnectorSchema(e.target.value);const first=(connectorInfo.tables||[]).find((x:any)=>x.table_schema===e.target.value);setConnectorTable(first?.table_name||"");}}>{[...new Set((connectorInfo.tables||[]).map((x:any)=>x.table_schema))].map((schema:any)=><option key={schema} value={schema}>{schema}</option>)}</select><select aria-label="PostgreSQL table" value={connectorTable} onChange={e=>setConnectorTable(e.target.value)}>{(connectorInfo.tables||[]).filter((x:any)=>x.table_schema===connectorSchema).map((item:any)=><option key={item.table_name} value={item.table_name}>{item.table_name}</option>)}</select><button className="primary-btn" disabled={connectorImporting||!connectorTable} onClick={async()=>{setConnectorImporting(true);setConnectorError("");try{const response=await fetch("/api/connectors",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({schema:connectorSchema,table:connectorTable})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Source import failed.");const save=await fetch("/api/datasets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:connectorSchema+"."+connectorTable,fileName:connectorSchema+"."+connectorTable,contentType:"application/json",records:data.records,profile:data.profile})});const saved=await save.json();if(!save.ok)throw new Error(saved.error||"The source was read but could not be saved as a dataset.");const profile=data.profile;const normalized=data.records.map((row:any,i:number)=>normalizeRow(row,i,profile.metric,profile.dateColumn)).filter(Boolean) as Order[];profile.rowCount=normalized.length;setSavedDatasetId(saved.datasetId||null);setDatasetProfile(profile);setRows(normalized);setDataset(connectorSchema+"."+connectorTable);setDatasetVersion(Number(saved.version)||null);setDatasetVersions([{version:Number(saved.version)||1,rowCount:normalized.length,createdAt:new Date().toISOString()}]);setRange("All time");setCategory("All categories");setSearch("");setChartFilter(null);setActive("Overview");setNotice("Imported "+normalized.length.toLocaleString()+" rows from "+connectorSchema+"."+connectorTable+".");}catch(error:any){setConnectorError(error.message||"Source import failed.");}finally{setConnectorImporting(false);}}}>{connectorImporting?"Importing…":"Import selected table"}</button></div><p style={{fontSize:11,color:"var(--muted)",marginTop:12}}>Read-only import · 25,000-row limit · manual refresh</p></>:<div className="notice" role="status">This database hasn't been connected yet. Ask the workspace owner to complete the server setup shown above. Once it's configured, its tables will appear here.</div>}
            </div>}
          </div>}
          {active==="Data model"&&<div className="panel" style={{padding:24}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><div className="panel-kicker">DATA MODEL · RELATIONSHIPS</div><h2>Bring two datasets together</h2></div><button className="secondary-btn" onClick={()=>setActive("Data connectors")}><ArrowLeft size={15}/> Back to data sources</button></div><p>Combine two files that describe related parts of your business. For example, match a sales file with a store lookup file using the Store number. You do not need to write code.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:10,marginTop:16}}>{[{n:"1",t:"Choose two files",d:"Pick the saved datasets you want to bring together."},{n:"2",t:"Check the match",d:"InsightPeer suggests shared columns and shows how many values match."},{n:"3",t:"Preview the result",d:"Review the rows before saving. Your original files stay unchanged."}] .map(x=><div key={x.n} style={{padding:14,border:"1px solid #dce4f0",borderRadius:12,background:"#f8faff"}}><b style={{color:"#5278b9"}}>{x.n}. {x.t}</b><p style={{fontSize:12,margin:"6px 0 0",color:"var(--muted)"}}>{x.d}</p></div>)}</div>{relationshipDatasets.length<2?<div className="empty-state" style={{padding:24,marginTop:16}}><Database size={22}/><b>Save at least two datasets first</b><span>Upload separate files or import a source table, then return here to define their relationship.</span></div>:<><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12,marginTop:18}}><label style={{fontSize:11}}>Left dataset<select value={joinLeftId} onChange={e=>{setJoinLeftId(e.target.value);setJoinResult(null);}}>{relationshipDatasets.map((item:any)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label style={{fontSize:11}}>Right dataset<select value={joinRightId} onChange={e=>{setJoinRightId(e.target.value);setJoinResult(null);}}>{relationshipDatasets.map((item:any)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label style={{fontSize:11}}>Join type<select value={joinType} onChange={e=>{setJoinType(e.target.value as "inner"|"left");setJoinResult(null);}}><option value="left">Left join · keep every left row</option><option value="inner">Inner join · matched rows only</option></select></label></div><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:16}}><button className="primary-btn" disabled={joinLoading||!joinLeftId||!joinRightId||joinLeftId===joinRightId} onClick={async()=>{setJoinLoading(true);setJoinError("");setJoinResult(null);try{const [lr,rr]=await Promise.all([fetch("/api/datasets?datasetId="+encodeURIComponent(joinLeftId),{credentials:"same-origin"}),fetch("/api/datasets?datasetId="+encodeURIComponent(joinRightId),{credentials:"same-origin"})]);const [ld,rd]=await Promise.all([lr.json(),rr.json()]);if(!lr.ok||!ld.dataset||!rr.ok||!rd.dataset)throw new Error(ld.error||rd.error||"Could not load both datasets.");const candidates=detectJoinKeys(ld.dataset.records,rd.dataset.records);setJoinCandidates(candidates);if(!candidates.length)throw new Error("No shared fields with enough exact-value overlap were found. Check the source headers and values first.");const selected=candidates.find((x:any)=>joinKey===x.leftKey+"::"+x.rightKey)||candidates[0];setJoinKey(selected.leftKey+"::"+selected.rightKey);const result=joinDatasets(ld.dataset.records,rd.dataset.records,{leftKey:selected.leftKey,rightKey:selected.rightKey,joinType,maxRows:25000});if(!result.records.length)throw new Error("No rows matched those keys. Try a left join or review the selected fields.");setJoinResult({...result,leftName:ld.dataset.name,rightName:rd.dataset.name,profile:profileDataset(result.records,ld.dataset.name+" joined with "+rd.dataset.name)});}catch(error:any){setJoinError(error.message||"Could not build the relationship preview.");}finally{setJoinLoading(false);}}}>{joinLoading?"Checking relationship…":"Detect keys and preview join"}</button>{joinCandidates.length>0&&<select aria-label="Join key pair" value={joinKey} onChange={e=>{setJoinKey(e.target.value);setJoinResult(null);}}>{joinCandidates.map((c:any)=><option key={c.leftKey+"::"+c.rightKey} value={c.leftKey+"::"+c.rightKey}>{c.leftKey} ↔ {c.rightKey} · {c.cardinality} · {(c.matchRate*100).toFixed(0)}% overlap</option>)}</select>}</div>{joinError&&<div className="notice" role="alert" style={{marginTop:14}}>{joinError}</div>}{joinResult&&<div style={{marginTop:20}}><div className="kpi-grid"><Kpi title="Output rows" value={joinResult.stats.outputRows.toLocaleString()} change="" positive={false} note="Capped at 25,000 rows" icon={Database} tint="blue" spark={[]}/><Kpi title="Matched left rows" value={joinResult.stats.matchedLeftRows.toLocaleString()} change="" positive={false} note="Exact key matches" icon={Target} tint="mint" spark={[]}/><Kpi title="Unmatched left rows" value={joinResult.stats.unmatchedLeftRows.toLocaleString()} change="" positive={false} note={joinType==="left"?"Retained with empty right fields":"Excluded from inner join"} icon={CircleHelp} tint="amber" spark={[]}/></div><div className="table-wrap" style={{marginTop:16}}><table><thead><tr>{Object.keys(joinResult.records[0]||{}).slice(0,8).map((field:string)=><th key={field}>{field}</th>)}</tr></thead><tbody>{joinResult.records.slice(0,10).map((row:any,i:number)=><tr key={i}>{Object.keys(joinResult.records[0]||{}).slice(0,8).map((field:string)=><td key={field}>{row[field]===null?"—":String(row[field]??"")}</td>)}</tr>)}</tbody></table></div><button className="primary-btn" style={{marginTop:16}} onClick={async()=>{try{const profile=joinResult.profile;profile.rowCount=joinResult.records.length;const response=await fetch("/api/datasets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:joinResult.leftName+" + "+joinResult.rightName,fileName:joinResult.leftName+" + "+joinResult.rightName,contentType:"application/json",records:joinResult.records,profile})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not save joined dataset.");const normalized=joinResult.records.map((row:any,i:number)=>normalizeRow(row,i,profile.metric,profile.dateColumn)).filter(Boolean) as Order[];setSavedDatasetId(data.datasetId||null);setDatasetProfile(profile);setRows(normalized);setDataset(joinResult.leftName+" + "+joinResult.rightName);setDatasetVersion(Number(data.version)||null);setDatasetVersions([{version:Number(data.version)||1,rowCount:normalized.length,createdAt:new Date().toISOString()}]);setActive("Overview");setNotice("Saved joined dataset with "+normalized.length.toLocaleString()+" rows.");}catch(error:any){setJoinError(error.message||"Could not save the joined dataset.");}}}>Save joined dataset</button></div>}</>}</div>}
          {active==="Investigate"&&<div className="panel" style={{padding:24}}>
            <div className="panel-kicker">INVESTIGATION WORKSPACE</div><h2>Find what changed and where it happened.</h2><p>Choose an investigation view. All views use your current dataset and active filters.</p>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"18px 0"}}>{["Trends & metrics","Groups & segments","Measures & fields","Dimensions","Explore data"].map(tab=><button key={tab} className={investigateTab===tab?"primary-btn":"secondary-btn"} onClick={()=>setInvestigateTab(tab)}>{tab}</button>)}</div>
            <AnalyticalWorkspace active={investigateTab} rows={rows} profile={datasetProfile} filtered={filtered} onCrossFilter={(field:string,value:string)=>setChartFilter({field,value})}/>
          </div>}
          {active==="Forecast"&&<div className="panel" style={{padding:24}}>
            <div className="panel-kicker">IVY FORECAST · BACKTESTED BASELINE</div><h2>What might happen next?</h2><p>Forecast the selected measure from its historical time pattern. The model tests against held-out history before projecting forward.</p>
            <div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"16px 0"}}><label style={{display:"grid",gap:5,fontSize:12}}>Time bucket<select value={forecastGranularity} onChange={e=>setForecastGranularity(e.target.value as "month"|"day")}><option value="month">Monthly</option><option value="day">Daily</option></select></label><label style={{display:"grid",gap:5,fontSize:12}}>Forecast horizon<select value={forecastHorizon} onChange={e=>setForecastHorizon(Number(e.target.value))}><option value={3}>3 periods</option><option value={6}>6 periods</option><option value={12}>12 periods</option></select></label></div>
            {!forecastResult.ready?<p>{forecastResult.reason} Available buckets: {forecastResult.bucketCount||0}.</p>:<><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))"}}><Kpi title="Backtest MAE" value={forecastResult.mae.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Average absolute error" icon={Target} tint="violet" spark={[]}/><Kpi title="Backtest MAPE" value={forecastResult.mape===null?"—":forecastResult.mape.toFixed(1)+"%"} change="" positive={false} note="Average percentage error" icon={Activity} tint="mint" spark={[]}/><Kpi title="History used" value={forecastResult.bucketCount.toLocaleString()} change="" positive={false} note={forecastResult.trainingBuckets+" train · "+forecastResult.holdoutBuckets+" holdout"} icon={CalendarDays} tint="amber" spark={[]}/></div><div style={{height:300,marginTop:20}}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={[...forecastResult.backtest.map((p:any)=>({period:new Date(p.date).toLocaleDateString(undefined,{month:"short",year:"2-digit"}),actual:p.actual,forecast:p.predicted})),...forecastResult.forecast.map((p:any)=>({period:new Date(p.date).toLocaleDateString(undefined,{month:"short",year:"2-digit"}),actual:null,forecast:p.value}))]}><CartesianGrid stroke="#e7ebf2" vertical={false}/><XAxis dataKey="period"/><YAxis/><Tooltip/><Line dataKey="actual" name="Actual" stroke="#8b7ce0" strokeWidth={2}/><Line dataKey="forecast" name="Forecast" stroke="#36a995" strokeWidth={2} strokeDasharray="5 4"/></ComposedChart></ResponsiveContainer></div><div className="table-wrap"><table><thead><tr><th>Period</th><th>Forecast</th><th>Lower estimate</th><th>Upper estimate</th></tr></thead><tbody>{forecastResult.forecast.map((p:any)=><tr key={p.date}><td>{new Date(p.date).toLocaleDateString(undefined,{month:"long",year:"numeric"})}</td><td>{p.value.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{p.lower.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{p.upper.toLocaleString(undefined,{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div><p style={{fontSize:11,color:"var(--muted)"}}>{forecastResult.note}</p></>}</div>}
          {active==="Alerts"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">ALERT CENTER</div><h2>Keep an eye on important changes.</h2><p>Alert rules and delivery history are not connected yet. This page is a clear place for them, without pretending notifications are active.</p><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",marginTop:20}}><Kpi title="Active rules" value="0" change="" positive={false} note="No rules configured" icon={Bell} tint="violet" spark={[]}/><Kpi title="Recent alerts" value="0" change="" positive={false} note="No alert events recorded" icon={Activity} tint="blue" spark={[]}/></div><div style={{padding:18,border:"1px dashed #cbd5e4",borderRadius:12,marginTop:18}}><b>Alert rules coming next</b><p style={{marginBottom:0}}>Threshold checks, data-quality warnings, and scheduled summaries need a persistent rule and notification service before they can be enabled.</p></div></div>}
          {active==="Workspaces"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">WORKSPACE</div><h2>{workspaceName}</h2><p>Your private InsightPeer workspace. Datasets are saved to your account and can be reopened from the dataset library.</p><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",marginTop:20}}><Kpi title="Current dataset" value={dataset} change="" positive={false} note={rows.length.toLocaleString()+" rows loaded"} icon={Database} tint="violet" spark={[]}/><Kpi title="Saved datasets" value={datasetLibrary.length.toLocaleString()} change="" positive={false} note="Available in your library" icon={Boxes} tint="mint" spark={[]}/><Kpi title="Saved analyses" value={savedAnalyses.length.toLocaleString()} change="" positive={false} note="Saved snapshots" icon={Bookmark} tint="blue" spark={[]}/></div><button className="primary-btn" style={{marginTop:18}} onClick={async()=>{const r=await fetch("/api/datasets?list=1",{credentials:"same-origin"});const d=await r.json();setDatasetLibrary(Array.isArray(d.datasets)?d.datasets:[]);setLibraryOpen(true);}}><Boxes size={15}/> Open dataset library</button></div>}
          {active==="Settings"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">PREFERENCES & ACCOUNT</div><h2>Settings</h2><p>Account details for your signed-in InsightPeer workspace.</p><div style={{display:"grid",gap:12,maxWidth:620,marginTop:20}}><label style={{display:"grid",gap:6,fontSize:12}}>Workspace name<input value={workspaceName} onChange={e=>setWorkspaceName(e.target.value)} aria-label="Workspace name"/></label><div style={{padding:14,border:"1px solid #dce4f0",borderRadius:10}}><b>{displayName}</b><p style={{margin:"5px 0 0",fontSize:12,color:"var(--muted)"}}>{authSession?.user?.email}</p></div><button className="secondary-btn" style={{width:"fit-content"}} onClick={()=>authClient.signOut()}><LogOut size={15}/> Sign out</button></div></div>}
          {active==="Reports"&&<div style={{display:"grid",gap:18}}><div className="panel" style={{padding:24}}><div className="panel-kicker">DATASET REPORT</div><h2>Data quality overview</h2><p>Quality checks are calculated from the uploaded dataset. Review the suggestions before changing source data.</p><div className="kpi-grid" style={{marginTop:18}}><Kpi title="Records" value={rows.length.toLocaleString()} change="" positive={false} note="Uploaded rows" icon={FileSpreadsheet} tint="violet" spark={[]}/><Kpi title="Exact duplicates" value={Number(datasetProfile.quality?.duplicateRows||0).toLocaleString()} change="" positive={false} note="Rows identical across all fields" icon={Boxes} tint="amber" spark={[]}/><Kpi title="Missing cells" value={Number(datasetProfile.quality?.missingCells||0).toLocaleString()} change="" positive={false} note={Number(datasetProfile.quality?.missingPercent||0)+"% of all cells"} icon={CircleHelp} tint="blue" spark={[]}/><Kpi title="Fields checked" value={String(datasetProfile.headers?.length||0)} change="" positive={false} note="Detected columns" icon={Target} tint="mint" spark={[]}/></div><div className="table-wrap" style={{marginTop:20}}><table><thead><tr><th>Field</th><th>Missing</th><th>Unique values</th><th>Numeric parse issues</th><th>Date parse issues</th><th>Assessment</th></tr></thead><tbody>{(datasetProfile.headers||[]).map((field:string)=>{const q=datasetProfile.quality?.fields?.[field]||{};const issues=Number(q.missingCount||0)+Number(q.numericParseFailures||0)+Number(q.dateParseFailures||0);return <tr key={field}><td><b>{field}</b></td><td>{Number(q.missingCount||0).toLocaleString()} ({Number(q.missingPercent||0)}%)</td><td>{Number(q.uniqueCount||0).toLocaleString()}</td><td>{Number(q.numericParseFailures||0)}</td><td>{Number(q.dateParseFailures||0)}</td><td><span className="chart-type-label">{issues?"Review":"Looks good"}</span></td></tr>;})}</tbody></table></div><button className="primary-btn" onClick={exportRows} style={{marginTop:18}}><Download size={15}/> Export filtered records</button></div><div className="panel" style={{padding:24}}><div className="panel-kicker">APPROVAL-BASED CLEANING</div><h2>Prepare a cleaned copy</h2><p>Choose one safe text cleanup. InsightPeer previews the affected rows, then exports a separate file only when you approve. The uploaded source stays unchanged.</p><div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:16}}><label style={{display:"grid",gap:6,fontSize:12}}>Field<select value={cleaningField} onChange={e=>setCleaningField(e.target.value)}><option value="">Choose a field</option>{(datasetProfile.headers||[]).map((field:string)=><option key={field} value={field}>{field}</option>)}</select></label><label style={{display:"grid",gap:6,fontSize:12}}>Cleanup<select value={cleaningAction} onChange={e=>setCleaningAction(e.target.value)}><option value="trim">Trim leading and trailing spaces</option><option value="blank-to-missing">Convert whitespace-only values to blank cells</option></select></label></div>{(()=>{const values=rows.map(r=>r.raw?.[cleaningField]);const affected=cleaningField?values.filter(v=>v!==null&&v!==undefined&&(cleaningAction==="trim"?String(v)!==String(v).trim():String(v).trim()==="")).length:0;return <div style={{marginTop:14,fontSize:12,color:"#aeb3c2"}}>{cleaningField?affected.toLocaleString()+" of "+rows.length.toLocaleString()+" rows would be changed.":"Select a field to calculate the preview."}</div>;})()}<button className="primary-btn" disabled={!cleaningField} onClick={exportCleanedCopy} style={{marginTop:14}}><Download size={15}/> Approve and export cleaned copy</button><p style={{fontSize:10,color:"#858b9d",marginTop:10}}>No values are filled or inferred. This version only trims text or converts whitespace-only cells to blanks.</p></div><div className="panel" style={{padding:24}}><div className="panel-kicker">IVY'S DATA CHECKLIST</div><h2>Suggested checks</h2><p>These are review prompts, not automatic edits. Your uploaded source data remains unchanged.</p><div className="insight-list">{(datasetProfile.quality?.warnings||[]).length?(datasetProfile.quality.warnings||[]).map((warning:string,i:number)=><div className="insight" key={warning}><div className={"insight-number n"+(i%3)}><CircleHelp size={15}/></div><div><b>{warning}</b><p>{warning.includes("personal information")?"Check whether these fields are necessary before sharing or exporting the dataset.":warning.includes("duplicate")?"Review whether identical rows are accidental duplicates before removing them.":warning.includes("missing")?"Decide whether to fill, exclude, or retain missing values based on the meaning of each field.":"Review source formats and confirm whether parsing failures represent invalid values or expected text."}</p></div></div>):<div className="insight"><div className="insight-number n1"><Target size={15}/></div><div><b>No quality warnings detected</b><p>Still review field definitions and confirm that the detected primary measure matches your business definition.</p></div></div>}</div></div></div>}

        </section>}
        {active==="Overview"&&datasetIntroOpen&&<section className="panel" style={{marginTop:16,padding:20}}><div style={{display:"flex",justifyContent:"space-between",gap:12}}><div><div className="panel-kicker">MEET YOUR DATASET · IVY'S INTRODUCTION</div><h2>Here's what your file contains</h2><p style={{fontSize:12,color:"#68788f"}}>A quick guide to the columns InsightPeer detected. Suggested meanings are inferred from column names and structure, not confirmed business definitions.</p></div><button className="secondary-btn compact" onClick={()=>setDatasetIntroOpen(false)}>Hide</button></div><div className="kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))"}}><Kpi title="Rows · individual entries" value={filtered.length.toLocaleString()} change="" positive={false} note="Records in current view" icon={FileSpreadsheet} tint="blue" spark={[]}/><Kpi title="Columns · recorded details" value={(datasetProfile.headers||[]).length.toLocaleString()} change="" positive={false} note="Fields in your file" icon={Database} tint="violet" spark={[]}/><Kpi title="Main number analyzed" value={primaryMetricLabel} change="" positive={false} note="The value being summarized" icon={Target} tint="mint" spark={[]}/><Kpi title="Date field" value={datasetProfile.dateColumn||"Not detected"} change="" positive={false} note="Used for time trends" icon={CalendarDays} tint="amber" spark={[]}/></div><b style={{fontSize:13}}>Your columns, in everyday language</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:9,marginTop:9}}>{(datasetProfile.headers||[]).filter((f:string)=>!/(email|phone|address|ssn|password|token|secret)/i.test(f)).slice(0,12).map((f:string)=>{const isMetric=f===datasetProfile.metric,isDate=f===datasetProfile.dateColumn,isDim=(datasetProfile.dimensionColumns||[]).includes(f),isNum=(datasetProfile.numericColumns||[]).includes(f);return <div key={f} style={{border:"1px solid #e5e9f1",borderRadius:10,padding:11}}><b style={{fontSize:12}}>{f}</b><p style={{fontSize:11,color:"#68788f",margin:"5px 0"}}>{isMetric?"Main number being analyzed.":isDate?"Date used to organize records over time.":isDim?"Field used to split records into groups for comparison.":isNum?"Additional numeric information.":"Descriptive information about each record."}</p>{!isMetric&&!isDate&&!isDim&&<button className="text-btn" onClick={()=>{setChatInput("Help me understand the column '"+f+"'. What can you infer, what is uncertain, and what should I confirm?");setChatOpen(true);}}>Ask Ivy about this column</button>}</div>;})}</div><p style={{fontSize:11,color:"#68788f",marginTop:12}}>Possible grouping fields: {(datasetProfile.dimensionColumns||[]).slice(0,4).join(", ")||"None detected"}. A row is one entry in your file; a column is one type of information recorded for that entry.</p><button className="text-btn" onClick={()=>{setChatInput("Introduce this dataset in plain English. Explain the detected columns and identify anything whose meaning is uncertain.");setChatOpen(true);}}>Have Ivy walk me through this dataset</button></section>}
        {active==="Overview"&&!datasetIntroOpen&&<button className="secondary-btn compact" style={{marginTop:12}} onClick={()=>setDatasetIntroOpen(true)}>Explain this dataset</button>}
        {active==="Overview"&&<>
        <div className="toolbar"><div className="dataset-label"><span className="file-icon"><FileSpreadsheet size={16}/></span><span><b>{dataset}</b><small>{rows.length.toLocaleString()} rows · {uniqueDimensionCount.toLocaleString()} {dimensionName}{uniqueDimensionCount===1?"":"s"}</small></span><span className="connected">● In this session</span></div><div className="toolbar-right"><span className="muted-label"><CalendarDays size={14}/> Period</span><select value={range} disabled={!datasetProfile.dateColumn} onChange={e=>{setRange(e.target.value);setActiveSavedView("");}}><option>All time</option><option>12 months</option><option>6 months</option><option>90 days</option><option>30 days</option></select><select value={category} onChange={e=>{setCategory(e.target.value);setActiveSavedView("");}}><option value="All categories">All {dimensionName}s</option>{categories.map(c=><option key={c}>{c}</option>)}</select><button className="filter-btn" onClick={()=>setFiltersOpen(v=>!v)} aria-expanded={filtersOpen}><Filter size={15}/> Filters <ChevronDown size={13}/></button></div></div>
        <div className="panel" style={{marginTop:12,padding:"16px 18px",display:"grid",gridTemplateColumns:"minmax(150px,1fr) minmax(240px,1.6fr) auto",gap:14,alignItems:"center"}}><div><div className="panel-kicker">SAVED VIEWS</div><b style={{fontSize:14,color:"#33445c"}}>Your saved filters</b><p style={{fontSize:11,color:"#7d899b",margin:"4px 0 0"}}>{savedViews.length} of 20 saved · available in this browser</p></div><div style={{display:"grid",gridTemplateColumns:"minmax(160px,1fr) minmax(180px,1fr)",gap:9}}><select aria-label="Apply saved view" value={activeSavedView} onChange={e=>applySavedView(e.target.value)} style={{width:"100%",minWidth:0,fontSize:13,padding:"10px 12px"}}><option value="">Choose a saved view</option>{savedViews.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select><input aria-label="Saved view name" value={savedViewName} onChange={e=>setSavedViewName(e.target.value)} placeholder="Name this view" style={{width:"100%",minWidth:0,fontSize:13,padding:"10px 12px"}}/></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="secondary-btn compact" onClick={saveCurrentView}>Save view</button>{activeSavedView&&<button className="text-btn" onClick={()=>deleteSavedView(activeSavedView)}>Delete</button>}</div></div>{filtersOpen&&<div className="filter-popover">{datasetProfile.statusColumn&&<label>Filter by {datasetProfile.statusColumn}<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>All statuses</option>{[...new Set(rows.map(r=>r.status))].sort().map(v=><option key={v}>{v}</option>)}</select></label>}<button className="secondary-btn compact" onClick={()=>{setStatusFilter("All statuses");setCategory("All categories");setSearch("");setRange("All time");setChartFilter(null);}}>Clear filters</button><button className="text-btn" onClick={()=>setFiltersOpen(false)}>Done</button></div>}
        <section className="panel" style={{marginBottom:18,padding:24}}>
          <div className="panel-head" style={{marginBottom:18}}>
            <div>
              <div className="panel-kicker">INSIGHTPEER · BUSINESS BRIEFING</div>
              <h2>Your business, explained.</h2>
              <p>The first answers a business team usually needs, with evidence from the selected dataset.</p>
            </div>
            <button className="secondary-btn compact" onClick={()=>{setChatInput("Prepare a complete business briefing from this dataset. Explain performance, changes and evidence-backed drivers, segments needing attention, unusual risks, recommended next steps, and likely questions from business teams. Clearly separate measured facts from possible explanations.");setChatOpen(true);}}>Ask Ivy for the full briefing</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginBottom:16}}>
            <div style={{background:"#f5f8ff",border:"1px solid #e2eaf8",borderRadius:13,padding:15}}>
              <div className="panel-kicker">BUSINESS PERFORMANCE</div><p style={{fontSize:10,color:"#718096",margin:"4px 0"}}>The total of the main number being analyzed, using records that have a usable value.</p>
              <div style={{fontSize:17,fontWeight:750,color:"#263954",marginTop:8}}>{insightSummary.metric}</div>
              <div style={{fontSize:22,fontWeight:800,color:"#263954",marginTop:4}}>{insightSummary.valid?insightSummary.total.toLocaleString(undefined,{maximumFractionDigits:1}):"Not available"}</div>
              <p style={{fontSize:11,color:"#718096",marginTop:5}}>Across {insightSummary.valid.toLocaleString()} records with a usable measure. Average per record: {insightSummary.valid?(insightSummary.average).toLocaleString(undefined,{maximumFractionDigits:1}):"—"}.</p>
            </div>
            <div style={{background:"#f1faf7",border:"1px solid #dcefe8",borderRadius:13,padding:15}}>
              <div className="panel-kicker">WHAT CHANGED</div><p style={{fontSize:10,color:"#718096",margin:"4px 0"}}>Compares the total in the latest selected number of days with the same-length period immediately before it.</p>
              {investigation&&investigation.changePercent!==null?<><div style={{fontSize:27,fontWeight:800,color:investigation.change>=0?"#168c73":"#c45f70",marginTop:8}}>{investigation.change>=0?"+":""}{investigation.changePercent.toFixed(1)}%</div><p style={{fontSize:11,color:"#718096",marginTop:5}}>{investigation.metric} {investigation.change>=0?"increased":"decreased"} over the latest {investigation.periodDays} days versus the previous period.</p></>:<p style={{fontSize:13,color:"#718096",marginTop:12}}>Not enough dated records in both periods to calculate a reliable change.</p>}
              <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:10}}>{[7,30,90,180].map(days=><button key={days} className={investigationPeriodDays===days?"primary-btn compact":"secondary-btn compact"} onClick={()=>setInvestigationPeriodDays(days)}>{days}d</button>)}</div>
            </div>
            <div style={{background:"#fff9ef",border:"1px solid #f2e8d5",borderRadius:13,padding:15}}>
              <div className="panel-kicker">DATA COMPLETENESS</div><p style={{fontSize:10,color:"#718096",margin:"4px 0"}}>The share of cells that contain a value in the selected records. Blank cells reduce this percentage.</p>
              <div style={{fontSize:27,fontWeight:800,color:"#9a6a27",marginTop:8}}>{(100-insightSummary.missingPercent).toFixed(1)}%</div>
              <p style={{fontSize:11,color:"#718096",marginTop:5}}>Estimated filled cells across the selected records. {insightSummary.missing.toLocaleString()} missing cells need review.</p>
            </div>
            <div style={{background:"#f7f4ff",border:"1px solid #e9e2f7",borderRadius:13,padding:15}}>
              <div className="panel-kicker">ATTENTION SIGNALS</div><p style={{fontSize:10,color:"#718096",margin:"4px 0"}}>Counts automated warnings and unusual values. A warning means “check this,” not “this is definitely wrong.”</p>
              <div style={{fontSize:27,fontWeight:800,color:"#6c58a8",marginTop:8}}>{automatedInsights.filter((item:any)=>item.severity==="high").length+(anomalySignals?.count||0)}</div>
              <p style={{fontSize:11,color:"#718096",marginTop:5}}>High-priority findings and unusual values to review. These are signals, not confirmed business problems.</p>
            </div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",gap:14}}>
            <div style={{border:"1px solid #e3e9f2",borderRadius:13,padding:17}}>
              <div className="panel-kicker">WHAT IS DRIVING PERFORMANCE?</div>
              <h3 style={{fontSize:15,margin:"7px 0 10px"}}>Which groups explain the change?</h3><details style={{fontSize:11,color:"#718096",margin:"0 0 9px"}}><summary style={{cursor:"pointer",fontWeight:700}}>What am I looking at?</summary><p style={{lineHeight:1.5,marginTop:6}}>Each line is one group from <b>{investigation?.groupBy||"the selected grouping field"}</b>. The two record counts show how many rows for that group were included in the earlier and current comparison windows. The percentage is that group’s share of the overall change, not its own growth rate. {investigation?.previous?.start&&investigation?.current?.start?("Earlier: "+new Date(investigation.previous.start).toLocaleDateString()+"–"+new Date(investigation.previous.end).toLocaleDateString()+". Current: "+new Date(investigation.current.start).toLocaleDateString()+"–"+new Date(investigation.current.end).toLocaleDateString()+"."):""}</p></details>
              {investigation?.drivers?.length?investigation.drivers.slice(0,4).map((driver:any,index:number)=><div key={driver.name} style={{padding:"9px 0",borderTop:"1px solid #edf1f6",display:"flex",justifyContent:"space-between",gap:12,fontSize:12}}>
                <span><b>{index+1}. {driver.name}</b><small style={{display:"block",color:"#8491a4",marginTop:3}}>{driver.previousRecords} earlier-period rows → {driver.currentRecords} current-period rows</small><button className="text-btn" style={{fontSize:10,marginTop:4}} onClick={()=>{setChartFilter({field:investigation.groupBy,value:driver.name});setActive("Investigate");setInvestigateTab("Explore data");}}>View these records</button></span>
                <b style={{color:driver.contribution>=0?"#168c73":"#c45f70",whiteSpace:"nowrap"}}>{driver.contributionShare===null?"—":(driver.contributionShare>0?"+":"")+driver.contributionShare.toFixed(1)+"%"}<small style={{display:"block",fontWeight:400,color:"#8491a4",textAlign:"right"}}>share of overall change</small></b>
              </div>):<p style={{fontSize:12,color:"#8491a4"}}>A period comparison is not available. Check that the dataset has a usable date and numeric measure.</p>}
              <p style={{fontSize:10,color:"#8491a4",marginTop:9}}>These segments explain the measured change mathematically. They do not prove the underlying business cause.</p>
            </div>
            <div style={{border:"1px solid #e3e9f2",borderRadius:13,padding:17}}>
              <div className="panel-kicker">WHICH AREAS NEED ATTENTION?</div>
              <h3 style={{fontSize:15,margin:"7px 0 10px"}}>Which groups have the highest and lowest totals?</h3><details style={{fontSize:11,color:"#718096",margin:"0 0 9px"}}><summary style={{cursor:"pointer",fontWeight:700}}>How should I read this?</summary><p style={{lineHeight:1.5,marginTop:6}}>Each block is a column in your file used to split records into groups. “Largest total” adds the selected number across all records in that group; “smallest total” does the same for the lowest group. The record count tells you how many rows were added. A larger total may simply reflect more records, so it does not automatically mean better performance.</p></details>
              {overviewSegmentRankings.length?overviewSegmentRankings.slice(0,3).map((item:any)=><div key={item.field} style={{padding:"9px 0",borderTop:"1px solid #edf1f6"}}>
                <b style={{fontSize:12,color:"#344761"}}>{item.field}</b>
                {item.top&&<p style={{fontSize:11,color:"#168c73",marginTop:5}}>Largest total: {item.top.name} · {item.top.total.toLocaleString(undefined,{maximumFractionDigits:1})} across {item.top.records.toLocaleString()} records</p>}
                {item.bottom&&<p style={{fontSize:11,color:"#b56b55",marginTop:3}}>Smallest total: {item.bottom.name} · {item.bottom.total.toLocaleString(undefined,{maximumFractionDigits:1})} across {item.bottom.records.toLocaleString()} records</p>}
              </div>):<p style={{fontSize:12,color:"#8491a4"}}>No categorical fields are available for segment comparisons.</p>}
              <p style={{fontSize:10,color:"#8491a4",marginTop:8}}>Totals show scale, not whether a segment is healthy. Compare per-record averages and business targets before judging performance.</p>
            </div>
            <div style={{border:"1px solid #e3e9f2",borderRadius:13,padding:17}}>
              <div className="panel-kicker">WHAT LOOKS UNUSUAL OR RISKY?</div>
              <h3 style={{fontSize:15,margin:"7px 0 10px"}}>Patterns worth checking</h3><details style={{fontSize:11,color:"#718096",margin:"0 0 9px"}}><summary style={{cursor:"pointer",fontWeight:700}}>What does a signal mean?</summary><p style={{lineHeight:1.5,marginTop:6}}>These are automated checks that found something unusual compared with the data’s own pattern or a statistical threshold. They are prompts for investigation, not proof of an error, fraud, or a business cause. Open the supporting records before taking action.</p></details>
              {automatedInsights.slice(0,5).map((item:any,index:number)=><div key={item.type+"-"+index} role={item.type==="outlier"?"button":undefined} tabIndex={item.type==="outlier"?0:undefined} onClick={item.type==="outlier"?()=>setOutlierReviewOpen(true):undefined} onKeyDown={item.type==="outlier"?(e:any)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOutlierReviewOpen(true);}}:undefined} style={{padding:"8px 0",borderTop:"1px solid #edf1f6",cursor:item.type==="outlier"?"pointer":undefined}}>
                <div style={{display:"flex",alignItems:"center",gap:7}}><span style={{width:7,height:7,borderRadius:8,background:item.severity==="high"?"#d97757":item.severity==="medium"?"#d5a34d":"#5a9e91"}}/><b style={{fontSize:12,color:"#344761"}}>{item.title}</b></div>
                <p style={{fontSize:11,color:"#718096",lineHeight:1.5,marginTop:4}}>{item.summary}</p>
                <p style={{fontSize:10,color:"#9aa4b2",marginTop:3}}>{item.caveat}</p>
              </div>)}
              {anomalySignals?.count>0&&<div style={{marginTop:8}}><p style={{fontSize:11,color:"#9a6a27"}}>{anomalySignals.count} unusual {anomalySignals.field} values fall outside the statistical review range. They need checking, not automatic removal.</p><button className="text-btn" style={{marginTop:7}} onClick={()=>setOutlierReviewOpen(true)}>Review {anomalySignals.count} flagged records <ChevronRight size={13}/></button></div>}
              {!automatedInsights.length&&!(anomalySignals?.count>0)&&<p style={{fontSize:12,color:"#8491a4"}}>No strong statistical warning was detected by the available checks. This does not rule out risks the dataset cannot measure.</p>}
            </div>
          </div>
          <div style={{marginTop:15,border:"1px solid #e3e9f2",borderRadius:13,padding:17}}>
            <div className="panel-kicker">WHAT SHOULD SOMEONE DO NEXT?</div>
            <h3 style={{fontSize:15,margin:"7px 0 10px"}}>Suggested next steps</h3><details style={{fontSize:11,color:"#718096",margin:"0 0 10px"}}><summary style={{cursor:"pointer",fontWeight:700}}>Why am I seeing these suggestions?</summary><p style={{lineHeight:1.5,marginTop:6}}>These are follow-up checks based on the changes, groups and unusual values found above. They are recommendations for what to investigate next, not actions InsightPeer has taken automatically.</p></details>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
              {(investigation?.change<0?[{title:"Investigate the decline",body:"Start with the segments contributing most to the negative change and check what changed in those groups."}]:[]).concat(automatedInsights.some((item:any)=>item.type==="concentration")?[{title:"Review dependency risk",body:"Check whether the business relies too heavily on the leading segment and whether a disruption plan is needed."}]:[]).concat((anomalySignals?.count||0)>0?[{title:"Validate unusual records",body:"Review the flagged source rows with the business owner before changing or excluding any values."}]:[]).concat(insightSummary.missing>0?[{title:"Resolve missing information",body:"Identify which fields are incomplete and whether the missing values affect reporting or decisions."}]:[]).concat([{title:"Confirm the business context",body:"Ask the data owner about promotions, pricing, supply, policy or operational events before treating a statistical relationship as a cause."}]).slice(0,4).map((step:any,index:number)=><div key={step.title} style={{background:"#f8fafd",borderRadius:10,padding:12}}><b style={{fontSize:12,color:"#344761"}}>{index+1}. {step.title}</b><p style={{fontSize:11,color:"#718096",lineHeight:1.5,marginTop:5}}>{step.body}</p></div>)}
            </div>
          </div>
          <div style={{marginTop:15,borderTop:"1px solid #edf1f6",paddingTop:14}}>
            <div className="panel-kicker">ANSWERS READY FOR YOUR TEAM</div>
            <h3 style={{fontSize:15,margin:"7px 0 10px"}}>Common questions, already answered</h3>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:10,marginTop:10}}>
              {overviewPreparedAnswers.map((item:any,index:number)=><div key={item.question} style={{border:"1px solid #e3e9f2",borderRadius:11,padding:13,background:"#fbfcfe"}}>
                <b style={{fontSize:12,color:"#344761"}}>{item.question}</b>
                <p style={{fontSize:11,color:"#718096",lineHeight:1.55,marginTop:7}}>{item.answer}</p>
                <button className="text-btn" style={{marginTop:5}} onClick={()=>{setChatInput(item.question+" Explain this further, show the supporting records, and tell me what additional context is needed.");setChatOpen(true);}}>Explore with Ivy</button>
              </div>)}
            </div>
          </div>
          <div style={{fontSize:10,color:"#8793a5",marginTop:14}}>Prepared from {filtered.length.toLocaleString()} selected records. Findings are descriptive. Contributions show where a change is recorded; causal explanations require supporting fields or business context. Recommendations are review steps, not automatic decisions.</div>
        </section>
        <div className="grid-main">
          <div className="panel revenue-panel">
            <div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"REVENUE OVER TIME":(primaryMetricLabel+" OVER TIME").toUpperCase()}</div><h2>{isRetailDataset?"Sales performance":"Measure trend"}</h2><p>Track how {isRetailDataset?"sales":primaryMetricLabel} changes across the selected period.</p></div><div className="panel-actions"><select value={hasOrderIdentifier?(metric==="Orders"?"Orders":"Sales"):"Sales"} onChange={e=>setMetric(e.target.value)}><option>Sales</option>{hasOrderIdentifier&&<option>Orders</option>}</select><button className="dots">···</button></div></div>
            <div className="chart-legend"><span><i className="legend-violet"/> {isRetailDataset?"Sales":primaryMetricLabel}</span>{hasOrderIdentifier&&<span><i className="legend-mint"/> Orders</span>}</div>
            <div className="revenue-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={monthly} margin={{top:10,right:8,left:0,bottom:0}}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9B8AFB" stopOpacity={.28}/><stop offset="95%" stopColor="#9B8AFB" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#292B38" vertical={false}/><XAxis dataKey="month" tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false}/><YAxis tickFormatter={v=>metric==="Sales"?shortMoney(v):v} tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false} width={54}/><Tooltip contentStyle={{background:"#ffffff",border:"1px solid #dce3ee",borderRadius:12,color:"#263448",boxShadow:"0 8px 24px rgba(39,57,83,.10)"}} formatter={(v:any)=>metric==="Sales"?money(v):v}/>{metric==="Sales"?<Area type="monotone" dataKey="sales" stroke="#9B8AFB" strokeWidth={2.5} fill="url(#salesFill)" activeDot={{r:5,fill:"#B5A9FF"}}/>:<Line type="monotone" dataKey="orders" stroke="#64C7B5" strokeWidth={2.5} dot={false} activeDot={{r:5}}/>}</ComposedChart></ResponsiveContainer></div>
            <div className="chart-foot"><span>Showing {filtered.length.toLocaleString()} records in current view</span><span className="chart-link" onClick={()=>setActive("Trends & metrics")}>View sales report <ChevronRight size={13}/></span></div>
          </div>
          <div className="panel insight-panel">
            <div className="panel-head"><div><div className="panel-kicker">QUICK FINDINGS</div><h2>What stands out</h2><p>Calculated from the data currently shown.</p></div><div className="signal-icon"><Sparkles size={17}/></div></div>
            <div className="insight-list">{insights.map((v,i)=><div className="insight" key={i}><div className={"insight-number n"+i}>{i===0?<TrendingUp size={15}/>:i===1?<Package size={15}/>:<CircleHelp size={15}/>}</div><div><b>{[isRetailDataset?"Top "+(dimensionName==="store"?"store":dimensionName):"Largest group",hasProductField?"Product highlight":"Product field", "Analysis limitation"][i]}</b><p>{v}</p></div></div>)}</div>
            <button className="text-btn" onClick={()=>setActive("Explore data")}>Explore insights <ChevronRight size={14}/></button>
          </div>
        </div>
        <div className="grid-bottom">
          <div className="panel category-panel"><div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"SALES BY "+dimensionName.toUpperCase():"GROUP BREAKDOWN"}</div><h2>{isRetailDataset?"Sales by "+dimensionName:"How the measure is distributed"}</h2><p>{isRetailDataset?"Share of total sales contributed by each "+dimensionName+".":"Distribution across the detected dimension."}</p></div><button className="dots">···</button></div><div className="category-content"><div className="donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={88} paddingAngle={3} stroke="none" cursor="pointer" onClick={(entry:any)=>{const value=String(entry?.name??"");if(value)setChartFilter({field:uniquePrimaryDimension||"category",value});}}>{categoryData.map((v,i)=><Cell key={v.name} fill={palette[i%palette.length]}/>)}</Pie><Tooltip formatter={(v:any)=>isRetailDataset?money(Number(v)):Number(v).toLocaleString(undefined,{maximumFractionDigits:2})}/></PieChart></ResponsiveContainer><div className="donut-center"><b>{isRetailDataset?shortMoney(totalSales):primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})}</b><small>{isRetailDataset?"Total sales":primaryMetricLabel}</small></div></div><div className="category-legend">{categoryData.slice(0,5).map((v,i)=><div className="legend-row" key={v.name}><span><i style={{background:palette[i%palette.length]}}/>{v.name}</span><b>{totalSales?(v.value/totalSales*100).toFixed(1):"0.0"}%</b></div>)}</div></div></div>
          <div className="panel product-panel"><div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"PRODUCT PERFORMANCE":"GROUP PERFORMANCE"}</div><h2>{isRetailDataset?(datasetProfile.headers?.some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))?"Top-performing products":"Product analysis unavailable"):"Largest groups"}</h2><p>{isRetailDataset&&!datasetProfile.headers?.some((k:string)=>/(^|_)(product|item|sku|product_name|item_name|title)(_|$)/i.test(k))?"This dataset has no product field.":"Ranked by "+(isRetailDataset?"sales":primaryMetricLabel)+" in the current selection."}</p></div><button className="text-btn" onClick={()=>setActive("Measures & fields")}>View all <ChevronRight size={14}/></button></div><div className="product-list">{topProducts.slice(0,5).map((p,i)=><div className="product-row" key={p.name}><div className="product-rank">{String(i+1).padStart(2,"0")}</div><div className="product-info"><b>{p.name}</b><div className="bar-track"><div style={{width:(p.sales/Math.max(topProducts[0]?.sales||1,1)*100)+"%",background:palette[i%palette.length]}}/></div></div><div className="product-value"><b>{isRetailDataset?money(p.sales):p.sales.toLocaleString(undefined,{maximumFractionDigits:2})}</b><small>{isRetailDataset?p.units+" units":"aggregated records"}</small></div></div>)}</div></div>
        </div>
        <div className="panel orders-panel"><div className="panel-head"><div><div className="panel-kicker">RECENT DATA</div><h2>{hasOrderIdentifier?"Recent orders":"Recent records"}</h2><p>Latest rows from the uploaded file, using its original columns.</p></div><button className="secondary-btn compact" onClick={()=>setActive("Explore data")}>Explore records <ChevronRight size={14}/></button></div><div className="table-wrap"><table><thead><tr>{recentColumns.map((key:string)=><th key={key}>{key.replace(/_/g," ").toUpperCase()}</th>)}</tr></thead><tbody>{recent.map((r,i)=><tr key={r.id+i}>{recentColumns.map((key:string)=><td key={key}>{String(r.raw?.[key]??"")}</td>)}</tr>)}</tbody></table></div></div>
        {activeChatHistory.filter((m:any)=>m.datasetName===dataset).flatMap((m:any)=>m.role==="assistant"?(m.charts?.length?m.charts.map((chart:any,i:number)=>({...m,chart,id:String(m.id)+"-"+i})):m.chart?[m]:[]):[]).map((m:any)=><div className="panel ai-chart-panel" key={"chart-"+m.id}><div className="panel-head"><div><div className="panel-kicker">AI-GENERATED ANALYSIS</div><h2>{m.chart.title}</h2><p>{m.chart.description||"Built from the currently filtered dataset."}</p></div><span className="chart-type-label">{String(m.chart.chartType||"bar").toUpperCase()}</span></div><div className="ai-chart"><ResponsiveContainer width="100%" height="100%">{m.chart.chartType==="line"?<LineChart data={buildGeneratedChartData(m.chart,filtered)}><CartesianGrid stroke="#292d3b" vertical={false}/><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis tick={{fill:"#858b9d",fontSize:10}}/><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Line type="monotone" dataKey="value" stroke="#9b8afb" strokeWidth={2.5}/></LineChart>:m.chart.chartType==="area"?<AreaChart data={buildGeneratedChartData(m.chart,filtered)}><CartesianGrid stroke="#292d3b" vertical={false}/><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis tick={{fill:"#858b9d",fontSize:10}}/><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Area type="monotone" dataKey="value" stroke="#9b8afb" fill="#9b8afb" fillOpacity={0.2}/></AreaChart>:m.chart.chartType==="scatter"?<ScatterChart><CartesianGrid stroke="#292d3b"/><XAxis type="number" dataKey="x" name={m.chart.scatterXField||"Average unit price"} tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis type="number" dataKey="y" name={m.chart.scatterYField||"Units sold"} tick={{fill:"#858b9d",fontSize:10}}/><Tooltip cursor={{strokeDasharray:"3 3"}} formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Scatter data={buildGeneratedChartData(m.chart,filtered)} fill="#9b8afb"/></ScatterChart>:m.chart.chartType==="pie"?<PieChart><Pie data={buildGeneratedChartData(m.chart,filtered)} dataKey="value" nameKey="name" outerRadius={105} label={(entry:any)=>{const values=buildGeneratedChartData(m.chart,filtered);const total=values.reduce((s:number,v:any)=>s+v.value,0);return entry.name+" "+(total?((entry.value/total)*100).toFixed(1):"0")+"%";}}>{buildGeneratedChartData(m.chart,filtered).map((v:any,i:number)=><Cell key={v.name} fill={palette[i%palette.length]}/>)}</Pie><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/></PieChart>:<BarChart layout={m.chart.orientation==="horizontal"?"vertical":"horizontal"} data={buildGeneratedChartData(m.chart,filtered)} margin={{top:10,right:18,left:12,bottom:10}}><CartesianGrid stroke="#292d3b" vertical={m.chart.orientation==="horizontal"} horizontal={m.chart.orientation!=="horizontal"}/>{m.chart.orientation==="horizontal"?<><XAxis type="number" tick={{fill:"#858b9d",fontSize:10}}/><YAxis type="category" dataKey="name" width={150} tick={{fill:"#a0a5b5",fontSize:10}}/></>:<><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}} axisLine={false} tickLine={false}/><YAxis tick={{fill:"#858b9d",fontSize:10}} axisLine={false} tickLine={false}/></>}<Tooltip contentStyle={{background:"#171923",border:"1px solid #343747",borderRadius:12}}/><Bar dataKey="value" fill="#9b8afb" radius={m.chart.orientation==="horizontal"?[0,6,6,0]:[6,6,0,0]}/></BarChart>}</ResponsiveContainer></div><div className="chart-explanation"><b>Insight &amp; interpretation</b><p>{m.insight||m.chart.description||"Review the displayed pattern against the selected date range and filters."}</p><small>Chart data is recalculated from the current dashboard filters.</small>{m.chart.trace&&<div style={{marginTop:9,paddingTop:9,borderTop:"1px solid #303342",fontSize:10,color:"#aeb3c2"}}><b style={{color:"#e5e7ef"}}>Calculation details:</b> {m.chart.trace.method}. {m.chart.trace.sourceFields?.length?"Measure: "+m.chart.trace.sourceFields.join(", ")+". ":""}{m.chart.trace.groupField?"Grouped by: "+m.chart.trace.groupField+". ":""}Based on {Number(m.chart.trace.recordsConsidered||0).toLocaleString()} records using current dashboard filters.</div>}</div></div>)}
        <footer><span>InsightPeer · Analytics workspace</span><span>Numbers are based on the selected dataset and filters. Verify source definitions before making business decisions.</span></footer>
        </>}
      </div>
    </section>
  
    {chatOpen&&<div className="chat-overlay">
      <div className="chat-backdrop" onClick={()=>setChatOpen(false)}></div>
      <aside className="chat-drawer">
        <div className="chat-header"><div className="chat-brand"><div className="chat-brand-icon"><Bot size={18}/></div><div><b>Ivy</b><small>Your personal InsightPeer · {dataset}</small></div></div><div className="chat-header-actions"><button title="New chat" onClick={startNewChat}><Plus size={16}/></button><button title="Clear chat history" onClick={clearChatHistory}><Trash2 size={16}/></button><button onClick={()=>setChatOpen(false)}><X size={18}/></button></div></div>
        <div className="chat-context"><Sparkles size={14}/> Answers use detected fields and your current dataset filters.</div>
        <section style={{padding:"10px 14px",borderBottom:"1px solid #303342",maxHeight:170,overflowY:"auto"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}><b style={{fontSize:12}}>Chat history</b><button className="text-btn" onClick={startNewChat}><Plus size={13}/> New chat</button></div>
          {conversations.length===0?<p style={{fontSize:11,color:"#9298aa",margin:0}}>Your conversations will appear here.</p>:<div style={{display:"grid",gap:4}}>{conversations.map((c:any)=><button key={c.id} onClick={()=>openConversation(c.id)} style={{textAlign:"left",padding:"7px 9px",borderRadius:8,border:c.id===activeChatId?"1px solid #c8c2ea":"1px solid transparent",background:c.id===activeChatId?"#edf1fb":"transparent",color:"#263448",cursor:"pointer",fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.title}</button>)}</div>}
        </section>
        <section style={{padding:"12px 18px",borderBottom:"1px solid #303342"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
            <b style={{fontSize:12}}>Saved analysis memory</b><span style={{fontSize:10,color:"#9298aa"}}>{savedAnalyses.length} saved</span>
          </div>
          {savedAnalyses.length===0?<p style={{fontSize:11,color:"#9298aa",margin:"7px 0 0"}}>Save an analysis from the dashboard to keep its summary in your account, even after clearing this chat.</p>:<div style={{display:"grid",gap:7,marginTop:9}}>
            {(showAllSavedAnalyses?savedAnalyses:savedAnalyses.slice(0,5)).map((item:any)=><div key={item.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"8px 9px",border:"1px solid #303342",borderRadius:9}}>
              <div style={{minWidth:0}}><b style={{display:"block",fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.title||item.dataset||"Saved analysis"}</b><small style={{display:"block",fontSize:10,color:"#9298aa"}}>{item.summary?.records??"—"} records · {item.savedAt?new Date(item.savedAt).toLocaleDateString():"Saved"} · {item.summary?.metricTotal!=null?Number(item.summary.metricTotal).toLocaleString(undefined,{maximumFractionDigits:2})+" total":""}</small></div>
              <button title="Delete saved analysis" aria-label="Delete saved analysis" onClick={()=>deleteAnalysisSnapshot(item.id)} style={{background:"transparent",border:0,color:"#aab0c0",cursor:"pointer",padding:5}}><Trash2 size={14}/></button>
            </div>)}
            {savedAnalyses.length>5&&<button className="text-btn" onClick={()=>setShowAllSavedAnalyses(v=>!v)} style={{justifySelf:"start"}}>{showAllSavedAnalyses?"Show fewer":"Show all "+savedAnalyses.length+" saved analyses"}</button>}
          </div>}
        </section>
        <div className="chat-messages">
          {activeChatHistory.length===0&&<div className="chat-welcome"><div className="chat-welcome-icon"><Sparkles size={23}/></div><h3>Hey, <strong>{displayName}! I’m Ivy, your personal InsightPeer.</strong></h3><p>I’ve got your data ready. What would you like to explore today?</p><div className="prompt-chips">{(isRetailDataset?["Which category drives the most sales?","Show monthly sales trend","Compare sales by city","Which products need attention?","Explain average order value"]:["Summarize this dataset","Which groups have the highest average "+primaryMetricLabel+"?","Show the distribution of "+primaryMetricLabel,"Which numeric fields are correlated?","Find missing values and outliers"]).map(q=><button key={q} onClick={()=>askPulse(q)}>{q}<ChevronRight size={13}/></button>)}</div></div>}
          {activeChatHistory.map((m:any)=><div className={"chat-message "+m.role} key={m.id}><div className="message-avatar">{m.role==="assistant"?<Bot size={15}/>:<span>You</span>}</div><div className="message-body"><div className="message-role">{m.role==="assistant"?"IVY":"YOU"} <span>{new Date(m.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</span></div><p>{m.content}</p>{m.evidence&&<details className="message-evidence"><summary>How Ivy calculated this</summary><div className="message-evidence-content"><p><b>Data used:</b> {Number(m.evidence.recordsConsidered||0).toLocaleString()} records from {m.evidence.dataset||dataset}.</p>{m.evidence.metric?.sourceColumn&&<p><b>Source column:</b> {m.evidence.metric.sourceColumn}. <b>Calculation:</b> {({sum:"Added together",average:"Average",count:"Counted records",min:"Lowest value",max:"Highest value"} as Record<string,string>)[m.evidence.metric.aggregation]||m.evidence.metric.aggregation}.</p>}{m.evidence.dateRange?.start&&m.evidence.dateRange?.end&&<p><b>Date coverage:</b> {new Date(m.evidence.dateRange.start).toLocaleDateString()} to {new Date(m.evidence.dateRange.end).toLocaleDateString()}.</p>}{m.evidence.reportingTimeZone&&<p><b>Time zone:</b> {m.evidence.reportingTimeZone.replaceAll("_"," ")}.</p>}<p><b>Definition status:</b> {m.evidence.metric?.approved?"Approved business definition":"Automatically detected column. Its business meaning has not been formally confirmed."}</p><p className="evidence-note">Calculations use the current dashboard filters. The source column name is shown so you can trace the result back to your file.</p></div></details>}{m.chart&&<button className="inline-chart-btn" onClick={()=>{setChatOpen(false);document.querySelector(".ai-chart-panel")?.scrollIntoView({behavior:"smooth",block:"start"});}}> <TrendingUp size={14}/> Show chart on dashboard</button>}</div></div>)}
          {chatBusy&&<div className="chat-message assistant"><div className="message-avatar"><Bot size={15}/></div><div className="typing"><i/><i/><i/></div></div>}
          <div ref={chatEndRef}/>
        </div>
        <div className="chat-composer"><textarea value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();askPulse();}}} placeholder="Ask anything about your dataset..." rows={2}/>{voiceError&&<div className="voice-error">{voiceError}</div>}<div className="composer-bottom"><span>{voiceListening?"Listening… Speak now":"Enter to send · Shift + Enter for a new line"}</span><div className="composer-actions"><button className={"voice-btn"+(voiceListening?" listening":"")} type="button" title={voiceListening?"Stop voice input":"Use voice input"} aria-label={voiceListening?"Stop voice input":"Use voice input"} onClick={toggleVoiceInput}>{voiceListening?<MicOff size={15}/>:<Mic size={15}/>}</button><button disabled={!chatInput.trim()||chatBusy} onClick={()=>askPulse()}><Send size={15}/></button></div></div></div>
        <div className="chat-footer"><History size={12}/> Conversations are saved to your InsightPeer account across devices.</div>
      </aside>
    </div>}

  </main>;
}

function Kpi({title,value,change,positive,note,icon:Icon,tint,spark}:{title:string,value:string,change:string,positive:boolean,note:string,icon:any,tint:string,spark:number[]}) {
  return <div className="kpi-card"><div className="kpi-top"><span>{title}</span><div className={"kpi-icon "+tint}><Icon size={17}/></div></div><div className="kpi-value">{value}</div><div className="kpi-bottom"><span className={positive?"positive":"neutral"}>{change&&<><ArrowUpRight size={14}/> {change}</>}</span><small>{note}</small>{spark.length>0&&<div className="spark">{spark.map((v,i)=><i key={i} style={{height:v+"%"}}/>)}</div>}</div></div>;
}
