"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { buildGeneratedChartData } from "../lib/analytics";
import { previewCleaning } from "../lib/cleaning";
import { profileDataset } from "../lib/profile";
import { buildSemanticModel } from "../lib/semantic";
import { buildChangeInvestigation } from "../lib/investigation";
import { authClient } from "../lib/auth-client";
import AuthScreen from "../components/auth-screen";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Boxes, BriefcaseBusiness, CalendarDays, LogOut,
  ChevronDown, ChevronRight, CircleHelp, Command, Download, FileSpreadsheet, Filter,
  LayoutDashboard, LifeBuoy, Menu, Package, PanelLeftClose, Plus, Search, Settings2,
  ShoppingBag, Sparkles, Target, TrendingUp, Upload, Users, Wallet, X, Zap, Bot, Send, MessageSquareText, History, Trash2, Bookmark, ChevronUp, PanelRightClose, Mic, MicOff
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie,
  LineChart, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis
} from "recharts";

type RowData = Record<string, any>;
type Order = { id: string; date: Date; customer: string; city: string; category: string; product: string; qty: number; sales: number; cost: number; status: string; raw?: RowData; measureName?: string };

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
const shortMoney = (n: number) => n >= 1e6 ? "$" + (n/1e6).toFixed(2) + "m" : n >= 1000 ? "$" + (n/1000).toFixed(1) + "k" : money(n);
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
  { label: "Overview", icon: LayoutDashboard, section: "WORKSPACE" },
  { label: "Trends & metrics", icon: TrendingUp },
  { label: "Groups & segments", icon: Users },
  { label: "Measures & fields", icon: Package },
  { label: "Dimensions", icon: Target },
  { label: "Explore data", icon: Activity },
  { label: "Scenario analysis", icon: Zap, section: "ANALYSIS" },
  { label: "Reports", icon: FileSpreadsheet },
];

function normalizeRow(raw: RowData, i: number, preferredMeasure?: string | null): Order | null {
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
  const dateKey=Object.keys(raw).find(k=>/(^|_)(date|time|timestamp|datetime|week|month|period)(_|$)/i.test(k)||/date|timestamp/i.test(k));
  const dateRaw=dateKey?raw[dateKey]:find("order_date","date","timestamp","created_at","week");
  let parsedDate:Date|null=null;
  if(typeof dateRaw==="number"&&dateRaw>20000&&dateRaw<80000){const parts=XLSX.SSF.parse_date_code(dateRaw);if(parts)parsedDate=new Date(parts.y,parts.m-1,parts.d,parts.H,parts.M,parts.S);}
  else if(dateRaw!==undefined){const d=new Date(dateRaw);if(!Number.isNaN(d.getTime()))parsedDate=d;}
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
  const qty=parseNumber(quantityRaw)??1;
  const id=String(find("order_id","invoice_id","transaction_id","record_id","event_id","id")??"ROW-"+(i+1));
  const categoricalKeys=entries.filter(([k])=>k!==dateKey&&k!==measure&&!numericKeys.some(n=>n.key===k)).map(([k])=>k);
  const identifierKeys=entries.filter(([k])=>/(^|_)(store|employee|student|patient|department|team|region|branch|site|location|group|class|category|segment|id|code)(_|$)/i.test(k)).map(([k])=>k);
  const dimensionKeys=[...new Set([...categoricalKeys,...identifierKeys])].filter(k=>!/(employee.?name|student.?name|patient.?name|customer.?name|(^|_)id(_|$)|identifier|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)/i.test(k));
  const categoryKey=dimensionKeys.find(k=>/(department|category|team|region|segment|class|group|type|store)/i.test(k))||dimensionKeys[0];
  const productKey=dimensionKeys.find(k=>k!==categoryKey&&/(product|role|job|subject|course|item|title|position|holiday|shift)/i.test(k))||dimensionKeys.find(k=>k!==categoryKey);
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
  const [dataset,setDataset] = useState("Demo commerce dataset");
  const [currentDatasetId,setCurrentDatasetId] = useState<string|null>(null);
  const [savedDatasets,setSavedDatasets] = useState<any[]>([]);
  const [datasetVersions,setDatasetVersions] = useState<any[]>([]);
  const [datasetVersion,setDatasetVersion] = useState<number|null>(null);
  const [restoringVersion,setRestoringVersion] = useState(false);
  const [cleaningOperation,setCleaningOperation] = useState("remove_exact_duplicates");
  const [cleaningField,setCleaningField] = useState("");
  const [cleaningPreview,setCleaningPreview] = useState<any>(null);
  const [cleaningBusy,setCleaningBusy] = useState(false);\n  const [selectedDrilldown,setSelectedDrilldown] = useState<any>(null);
  const [datasetProfile,setDatasetProfile] = useState<any>({kind:"Retail / sales",metric:"Sales",numericColumns:["sales"],categoricalColumns:["category","product"],dimensionColumns:["category","product"],headers:["sales","date","category","product"],dateColumn:"date",rowCount:demo.length});
  const semanticModel = useMemo(()=>buildSemanticModel(datasetProfile),[datasetProfile]);
  const [active,setActive] = useState("Overview");
  const [range,setRange] = useState("All time");
  const [category,setCategory] = useState("All categories");
  const [statusFilter,setStatusFilter] = useState("All statuses");
  const [filtersOpen,setFiltersOpen] = useState(false);
  const [search,setSearch] = useState("");
  const [notice,setNotice] = useState("");
  const [sidebarOpen,setSidebarOpen] = useState(true);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [accountMenuOpen,setAccountMenuOpen] = useState(false);
  const [chatOpen,setChatOpen] = useState(false);
  const [chatInput,setChatInput] = useState("");
  const [chatBusy,setChatBusy] = useState(false);
  const [chatHistory,setChatHistory] = useState<any[]>([]);
  const [chatHistoryLoaded,setChatHistoryLoaded] = useState(false);
  const [savedAnalyses,setSavedAnalyses] = useState<any[]>([]);
  const [showAllSavedAnalyses,setShowAllSavedAnalyses] = useState(false);
  const [savingAnalysis,setSavingAnalysis] = useState(false);
  const [voiceListening,setVoiceListening] = useState(false);
  const [voiceError,setVoiceError] = useState("");
  const [chatChart,setChatChart] = useState<any>(null);
  const [whatIf,setWhatIf] = useState(8);
  const [metric,setMetric] = useState("Sales");
  const fileRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const speechRecognitionRef = useRef<any>(null);
  useEffect(()=>{
    if(!chatOpen&&voiceListening){speechRecognitionRef.current?.stop();setVoiceListening(false);}
  },[chatOpen,voiceListening]);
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
    fetch("/api/datasets?list=1",{credentials:"same-origin"})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load your dataset library.");return data;})
      .then(data=>{if(!cancelled)setSavedDatasets(Array.isArray(data.datasets)?data.datasets:[]);})
      .catch(error=>{if(!cancelled)setNotice(error.message||"Your saved dataset library could not be loaded.");});
    fetch("/api/datasets",{credentials:"same-origin"})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not restore your dataset.");return data;})
      .then(data=>{
        if(cancelled||!data.dataset||!Array.isArray(data.dataset.records)||!data.dataset.records.length)return;
        const restored=data.dataset;
        const restoredProfile=profileDataset(restored.records,restored.fileName||restored.name);
        const restoredRows=restored.records.map((row:any,i:number)=>normalizeRow(row,i,restoredProfile.metric)).filter(Boolean) as Order[];
        if(!restoredRows.length)return;
        restoredProfile.rowCount=restoredRows.length;
        setDatasetProfile(restoredProfile);setRows(restoredRows);setDataset(restored.name||restored.fileName||"Saved dataset");setCurrentDatasetId(restored.id||null);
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
  useEffect(()=>{ chatEndRef.current?.scrollIntoView({behavior:"smooth"}); },[chatHistory,chatBusy]);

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
      (!search || [r.id,r.customer,r.product,r.city,...Object.values(r.raw||{})].join(" ").toLowerCase().includes(search.toLowerCase())));
  },[rows,range,category,statusFilter,search,maxDate]);
  const investigation = useMemo(()=>{
    const comparisonRows=rows.filter(r=>(category==="All categories"||r.category===category)&&
      (statusFilter==="All statuses"||r.status===statusFilter)&&
      (!search||[r.id,r.customer,r.product,r.city,...Object.values(r.raw||{})].join(" ").toLowerCase().includes(search.toLowerCase())));
    const dimension=datasetProfile.dimensionColumns?.[0];
    const metric=datasetProfile.metric;
    return buildChangeInvestigation(comparisonRows,{
      periodDays:30,
      metricLabel:metric||"Record count",
      groupLabel:dimension||"Group",
      dateAccessor:(row:any)=>row.date,
      valueAccessor:(row:any)=>metric==="Record count"?1:metric&&row.raw?row.raw[metric]:row.sales,
      groupAccessor:(row:any)=>dimension&&row.raw?row.raw[dimension]:row.category
    });
  },[rows,category,statusFilter,search,datasetProfile]);
  const isRetailDataset = datasetProfile.kind === "Retail / sales";
  const primaryMetricLabel = String(datasetProfile.metric || "Record count");
  const parseMetric = (value:any):number|null => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const source=String(value).trim();
    const normalized=(source.startsWith("(")&&source.endsWith(")")?"-"+source.slice(1,-1):source).replace(/[$,%\s]/g,"").replace(/,/g,"");
    if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
    const parsed=Number(normalized); return Number.isFinite(parsed)?parsed:null;
  };
  const primaryValues = filtered.map(r=>primaryMetricLabel==="Record count"?1:parseMetric(r.raw?.[primaryMetricLabel])).filter((v):v is number=>v!==null);
  const primaryMetricTotal = primaryValues.reduce((sum,value)=>sum+value,0);
  const averagePrimaryMetric = primaryValues.length ? primaryMetricTotal/primaryValues.length : 0;
  const orderField = datasetProfile.headers?.find((field:string)=>/(^|[_\s-])(order|transaction|invoice)[_\s-]?id($|[_\s-])/i.test(field)) || null;
  const customerField = datasetProfile.headers?.find((field:string)=>/(^|[_\s-])(customer|client|buyer|user)[_\s-]?id($|[_\s-])/i.test(field)) || null;
  const totalOrders = orderField ? new Set(filtered.map(r=>r.raw?.[orderField]).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(String)).size : null;
  const customerCount = customerField ? new Set(filtered.map(r=>r.raw?.[customerField]).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(String)).size : null;
  const unitsField = (datasetProfile.numericColumns||[]).find((field:string)=>/^(quantity|qty|units|units_sold|unit_count)$/i.test(field)) || null;
  const unitValues = unitsField ? filtered.map(r=>parseMetric(r.raw?.[unitsField])).filter((v):v is number=>v!==null) : [];
  const units = unitValues.reduce((sum,value)=>sum+value,0);
  const salesField = datasetProfile.numericColumns?.find((field:string)=>/^(sales|weekly_sales|net_revenue|gross_revenue|revenue|total_sales|sales_amount|amount)$/i.test(field)) || null;
  const totalSales = salesField ? filtered.map(r=>parseMetric(r.raw?.[salesField])).filter((v):v is number=>v!==null).reduce((sum,value)=>sum+value,0) : primaryMetricTotal;
  const aov = orderField && salesField ? (() => {
    const grouped=new Map<string,number>();
    filtered.forEach(r=>{const id=r.raw?.[orderField],value=parseMetric(r.raw?.[salesField]);if(id!==null&&id!==undefined&&String(id).trim()!==""&&value!==null)grouped.set(String(id),(grouped.get(String(id))||0)+value);});
    return grouped.size?[...grouped.values()].reduce((sum,value)=>sum+value,0)/grouped.size:0;
  })() : 0;
  const primaryDimensionLabel = String(datasetProfile.dimensionColumns?.[0] || "Groups");
  const costField=datasetProfile.numericColumns?.find((field:string)=>/^(cost|cogs|total_cost|expense)$/i.test(field)) || null;
  const hasCost=Boolean(salesField&&costField&&filtered.some(r=>parseMetric(r.raw?.[costField])!==null));
  const profit=hasCost?filtered.reduce((sum,r)=>sum+(parseMetric(r.raw?.[salesField!])??0)-(parseMetric(r.raw?.[costField!])??0),0):0;
  const categories = [...new Set(rows.map(r=>r.category))].sort();
  const monthly = useMemo(()=>{
    const grouped = new Map<string,{month:string,sales:number,orders:Set<string>,sortKey:number}>();
    filtered.forEach(r=>{
      if(r.date.getTime()<=0)return;
      const sortKey=new Date(r.date.getFullYear(),r.date.getMonth(),1).getTime();
      const month=r.date.toLocaleString("en-US",{month:"short",year:"2-digit"});
      if(!grouped.has(month))grouped.set(month,{month,sales:0,orders:new Set(),sortKey});
      const v=grouped.get(month)!;
      const amount=parseMetric(r.raw?.[salesField||primaryMetricLabel]);
      if(amount!==null)v.sales+=amount;
      if(orderField){const id=r.raw?.[orderField];if(id!==null&&id!==undefined&&String(id).trim()!=="")v.orders.add(String(id));}
    });
    return [...grouped.values()].map(v=>({month:v.month,sales:Number(v.sales.toFixed(2)),orders:orderField?v.orders.size:0,sortKey:v.sortKey})).sort((a,b)=>a.sortKey-b.sortKey);
  },[filtered,datasetProfile,primaryMetricLabel,salesField,orderField]);
  const categoryData = useMemo(()=>{
    const dimension=datasetProfile.dimensionColumns?.[0];
    const groups=new Map<string,number>();
    filtered.forEach(r=>{
      const rawValue=dimension?r.raw?.[dimension]:null;
      const name=rawValue===null||rawValue===undefined||String(rawValue).trim()===""?"Missing":String(rawValue);
      const value=parseMetric(r.raw?.[primaryMetricLabel]);
      groups.set(name,(groups.get(name)||0)+(value??0));
    });
    return [...groups.entries()].map(([name,value])=>({name,value:Number(value.toFixed(2))})).sort((a,b)=>b.value-a.value);
  },[filtered,datasetProfile,primaryMetricLabel]);

  function openGroupDrilldown(field:string, value:string) {
    const matching = filtered.filter((row:any) => {
      const rawValue = row.raw?.[field];
      const label = rawValue === null || rawValue === undefined || String(rawValue).trim() === "" ? "Missing" : String(rawValue);
      return label === String(value);
    });
    const values = matching.map((row:any)=>parseMetric(row.raw?.[primaryMetricLabel])).filter((value:number|null):value is number=>value!==null);
    const sum = values.reduce((total:number,value:number)=>total+value,0);
    const uniqueCount = (fieldName:string|null) => fieldName ? new Set(matching.map((row:any)=>row.raw?.[fieldName]).filter((value:any)=>value!==null&&value!==undefined&&String(value).trim()!=="").map(String)).size : null;
    setSelectedDrilldown({field,value:String(value),rows:matching,recordCount:matching.length,validCount:values.length,total:sum,average:values.length?sum/values.length:0,orders:uniqueCount(orderField),customers:uniqueCount(customerField)});
  }
\n  const topProducts = useMemo(()=>{
    const dimension=datasetProfile.dimensionColumns?.find((field:string)=>/(product|item|category|store|department|team|region|branch|site)/i.test(field)) || datasetProfile.dimensionColumns?.[0];
    const groups=new Map<string,{name:string,sales:number,units:number}>();
    filtered.forEach(r=>{
      const rawValue=dimension?r.raw?.[dimension]:null;
      const name=rawValue===null||rawValue===undefined||String(rawValue).trim()===""?"Missing":String(rawValue);
      const value=parseMetric(r.raw?.[primaryMetricLabel])??0;
      const current=groups.get(name)||{name,sales:0,units:0};
      current.sales+=value;
      current.units+=unitsField?(parseMetric(r.raw?.[unitsField])??0):1;
      groups.set(name,current);
    });
    return [...groups.values()].sort((a,b)=>b.sales-a.sales).slice(0,6);
  },[filtered,datasetProfile,primaryMetricLabel,unitsField]);
  const recent = [...filtered].sort((a,b)=>b.date.getTime()-a.date.getTime()).slice(0,7);
  const customerPerformance = useMemo(()=>{if(!customerField)return [];const groups=new Map<string,{name:string,sales:number,orders:Set<string>}>();filtered.forEach(r=>{const id=r.raw?.[customerField];if(id===null||id===undefined||String(id).trim()==="")return;const name=String(id);const current=groups.get(name)||{name,sales:0,orders:new Set<string>()};current.sales+=parseMetric(r.raw?.[primaryMetricLabel])??0;const order=r.raw?.[orderField||""];if(order!==null&&order!==undefined&&String(order).trim()!=="")current.orders.add(String(order));groups.set(name,current);});return [...groups.values()].map(v=>({...v,orders:orderField?v.orders.size:undefined})).sort((a,b)=>b.sales-a.sales).slice(0,20);},[filtered,customerField,orderField,primaryMetricLabel]);
  const cityPerformance = useMemo(()=>{const field=datasetProfile.headers?.find((key:string)=>/(city|location|region|country|store|branch|site)/i.test(key));if(!field)return [];const groups=new Map<string,{name:string,sales:number}>();filtered.forEach(r=>{const raw=r.raw?.[field];if(raw===null||raw===undefined||String(raw).trim()==="")return;const name=String(raw);const current=groups.get(name)||{name,sales:0};current.sales+=parseMetric(r.raw?.[primaryMetricLabel])??0;groups.set(name,current);});return [...groups.values()].sort((a,b)=>b.sales-a.sales);},[filtered,datasetProfile,primaryMetricLabel]);
  const productPerformance = topProducts;
  const insights = isRetailDataset ? [
    categoryData[0] ? categoryData[0].name+" leads the current selection with "+Math.round(categoryData[0].value/Math.max(totalSales,1)*100)+"% of sales." : "Upload data to generate insights.",
    topProducts[0] ? topProducts[0].name+" is your highest-selling product in this view." : "No product activity in this selection.",
    hasCost ? "Estimated gross margin is "+(profit/Math.max(totalSales,1)*100).toFixed(1)+"% based on the supplied cost fields." : "Add product cost or COGS fields to unlock margin analysis."
  ] : [
    categoryData[0] ? categoryData[0].name+" has the largest aggregate for "+primaryMetricLabel+" in the current selection." : "No dimension values are available for comparison.",
    "InsightPeer detected "+(datasetProfile.numericColumns||[]).length+" numeric fields and "+(datasetProfile.dimensionColumns||[]).length+" dimensions for analysis.",
    datasetProfile.dateColumn ? "A time field ("+datasetProfile.dateColumn+") is available for trend analysis." : "No date field was detected, so time-series analysis is unavailable."
  ];

  async function handleUpload(file?: File) {
    if(!file) return;
    try {
      let raw: RowData[]=[];
      if(file.name.toLowerCase().endsWith(".csv")) {
        raw=await new Promise((resolve,reject)=>Papa.parse(file,{header:true,skipEmptyLines:true,complete:r=>resolve(r.data as RowData[]),error:reject}));
      } else if(file.name.match(/\.(xlsx|xls)$/i)) {
        const book=XLSX.read(await file.arrayBuffer(),{type:"array"});
        raw=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{defval:""}) as RowData[];
      } else if(file.name.endsWith(".json")) {
        const json=JSON.parse(await file.text());raw=Array.isArray(json)?json:(json.data||json.rows||json.records||json.results||json.orders||json.items||[]);
      } else throw new Error("Use CSV, Excel or JSON for now.");
      if(!raw.length||!raw[0]||typeof raw[0]!=="object") throw new Error("This file has no readable records. Check that it contains tabular rows with column headers.");
      const profile=profileDataset(raw,file.name);
      const {headers,numericColumns,dateColumn,categoricalColumns,dimensionColumns,metric:primaryMeasure,kind}=profile;
      const normalized=raw.map((row,i)=>normalizeRow(row,i,primaryMeasure)).filter(Boolean) as Order[];
      if(!normalized.length) throw new Error("This file has no readable data rows after removing empty rows.");
      profile.rowCount=normalized.length;
      const persistResponse=await fetch("/api/datasets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:file.name,fileName:file.name,contentType:file.type||"application/octet-stream",records:raw,profile})});
      const persistData=await persistResponse.json();
      if(!persistResponse.ok) throw new Error(persistData.error||"The dataset could not be saved to your InsightPeer account.");
      setDatasetProfile(profile);
      setRows(normalized);setDataset(file.name);setCurrentDatasetId(persistData.datasetId||null);setDatasetVersion(Number(persistData.version)||null);
      fetch("/api/datasets?list=1",{credentials:"same-origin"}).then(r=>r.json()).then(data=>setSavedDatasets(Array.isArray(data.datasets)?data.datasets:[])).catch(()=>{});
      setDatasetVersions(prev=>dataset===file.name?[{version:Number(persistData.version),rowCount:normalized.length,createdAt:new Date().toISOString()},...prev.filter(v=>Number(v.version)!==Number(persistData.version))].slice(0,50):[{version:Number(persistData.version),rowCount:normalized.length,createdAt:new Date().toISOString()}]);
      setRange("All time");setCategory("All categories");setSearch("");
      const missingDates=dateColumn?normalized.filter(r=>r.date.getTime()===0).length:normalized.length;
      const warnings=[!primaryMeasure?"no numeric measure found; record counts and categorical analysis are available":"primary measure detected: "+primaryMeasure,missingDates?missingDates+" rows have no recognized date":"",!categoricalColumns.length?"no categorical dimensions detected":"",...(profile.quality?.warnings||[])].filter(Boolean);
      setNotice("Saved dataset version "+persistData.version+" to your InsightPeer account. Diagnosed "+kind+" dataset: "+normalized.length.toLocaleString()+" records, "+headers.length+" columns. "+warnings.join("; ")+".");
    } catch(e:any) {setNotice(e.message||"Could not read this file.");}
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
      const values=filtered.map(r=>r.raw?.[key]).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(v=>{const s=String(v).trim();const n=Number((s.startsWith("(")&&s.endsWith(")")?"-"+s.slice(1,-1):s).replace(/[$,%\s,]/g,""));return n;}).filter(Number.isFinite);
      numericValues[key]=values;
      const sorted=[...values].sort((a,b)=>a-b);
      const q=(p:number)=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))]:null;
      const median=sorted.length?(sorted.length%2?sorted[Math.floor(sorted.length/2)]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2):null;
      const mean=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
      const variance=mean===null?null:values.reduce((sum,v)=>sum+(v-mean)**2,0)/values.length;
      const q1=q(.25),q3=q(.75),iqr=q1!==null&&q3!==null?q3-q1:0;
      numericSummary[key]={count:values.length,missing:filtered.length-values.length,unique:new Set(values).size,min:sorted[0]??null,max:sorted[sorted.length-1]??null,mean,median,q1,q3,standard_deviation:variance===null?null:Math.sqrt(variance),sum:values.reduce((a,b)=>a+b,0),negative_count:values.filter(v=>v<0).length,zero_count:values.filter(v=>v===0).length,iqr_outliers:iqr?values.filter(v=>v<q1!-1.5*iqr||v>q3!+1.5*iqr).length:0};
    });
    const nonEmpty=(v:any)=>v!==null&&v!==undefined&&String(v).trim()!=="";
    const parseExactNumber=(v:any):number|null=>{if(!nonEmpty(v))return null;const s=String(v).trim();const normalized=(s.startsWith("(")&&s.endsWith(")")?"-"+s.slice(1,-1):s).replace(/[$,%\s,]/g,"");if(!/^-?\d+(\.\d+)?$/.test(normalized))return null;const n=Number(normalized);return Number.isFinite(n)?n:null;};
    const dateField=datasetProfile.dateColumn;
    const validDateValue=(v:any)=>typeof v==="number"&&v>20000&&v<80000?true:!Number.isNaN(new Date(v).getTime());
    const columnQuality=Object.fromEntries((datasetProfile.headers||[]).map((field:string)=>{const vals=filtered.map(r=>r.raw?.[field]);const present=vals.filter(nonEmpty);return [field,{missing:vals.length-present.length,invalid_numeric:(datasetProfile.numericColumns||[]).includes(field)?present.filter(v=>parseExactNumber(v)===null).length:0,invalid_date:field===dateField?present.filter(v=>!validDateValue(v)).length:0,unique:new Set(present.map(v=>String(v))).size}];}));
    const exactRowKeys=filtered.map(r=>{const raw=r.raw||{};return JSON.stringify(Object.fromEntries(Object.keys(raw).sort().map(key=>[key,raw[key]])));});
    const duplicateRows=exactRowKeys.length-new Set(exactRowKeys).size;
    const findField=(patterns:RegExp[]) => (datasetProfile.headers||[]).find((field:string)=>patterns.some(pattern=>pattern.test(field)));
    const orderField=findField([/(^|[_\s-])(order|transaction|invoice)[_\s-]?id($|[_\s-])/i]);
    const customerField=findField([/(^|[_\s-])(customer|client|buyer|user)[_\s-]?id($|[_\s-])/i]);
    const repeatedCount=(field:string|null)=>field?(()=>{const vals=filtered.map(r=>r.raw?.[field]).filter(nonEmpty).map(v=>String(v));return vals.length-new Set(vals).size;})():null;
    const transactionTotals:Record<string,any>={};
    if(orderField){(datasetProfile.numericColumns||[]).forEach((field:string)=>{const sums=new Map<string,number>();filtered.forEach(r=>{const id=r.raw?.[orderField],v=parseExactNumber(r.raw?.[field]);if(nonEmpty(id)&&v!==null)sums.set(String(id),(sums.get(String(id))||0)+v);});const values=[...sums.values()];transactionTotals[field]={count:values.length,mean:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,median:values.length?(()=>{const sorted=[...values].sort((a,b)=>a-b);const mid=Math.floor(sorted.length/2);return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;})():null};});}
    const customerTotals:Record<string,any[]>={};
    if(customerField){(datasetProfile.numericColumns||[]).forEach((measure:string)=>{const groups=new Map<string,{sum:number,count:number}>();filtered.forEach(r=>{const id=r.raw?.[customerField],v=parseExactNumber(r.raw?.[measure]);if(!nonEmpty(id)||v===null)return;const item=groups.get(String(id))||{sum:0,count:0};item.sum+=v;item.count++;groups.set(String(id),item);});customerTotals[measure]=[...groups.entries()].map(([name,v])=>({name,total:Number(v.sum.toFixed(2)),records:v.count})).sort((a,b)=>b.total-a.total);});}
    const correlations:Record<string,any>={};
    const numericKeys=Object.keys(numericValues).slice(0,12);
    numericKeys.forEach((a,i)=>numericKeys.slice(i+1).forEach(b=>{
      const pairs=filtered.map(r=>[Number(String(r.raw?.[a]??"").replace(/[$,%\s,]/g,"")),Number(String(r.raw?.[b]??"").replace(/[$,%\s,]/g,""))] as [number,number]).filter((pair,i)=>{const ra=filtered[i]?.raw?.[a],rb=filtered[i]?.raw?.[b];return ra!==null&&ra!==undefined&&String(ra).trim()!==""&&rb!==null&&rb!==undefined&&String(rb).trim()!==""&&Number.isFinite(pair[0])&&Number.isFinite(pair[1]);});
      if(pairs.length<3)return;
      const mx=pairs.reduce((s,p)=>s+p[0],0)/pairs.length,my=pairs.reduce((s,p)=>s+p[1],0)/pairs.length;
      const numerator=pairs.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0);
      const dx=Math.sqrt(pairs.reduce((s,p)=>s+(p[0]-mx)**2,0)),dy=Math.sqrt(pairs.reduce((s,p)=>s+(p[1]-my)**2,0));
      correlations[a+" ↔ "+b]={pearson_r:dx&&dy?Number((numerator/(dx*dy)).toFixed(4)):null,pairs:pairs.length};
    }));
    const dimensionSummary:Record<string,any[]>={};
    const dimensionMetricSummaries:Record<string,Record<string,any[]>>={};
    (datasetProfile.dimensionColumns||[]).filter((key:string)=>!/(employee.?id|student.?id|patient.?id|customer.?id|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)/i.test(key)).slice(0,12).forEach((key:string)=>{
      const groups=new Map<string,{count:number,sums:Record<string,number>,validCounts:Record<string,number>,orderIds:Set<string>}>();
      filtered.forEach(r=>{
        const rawValue=r.raw?.[key];
        const label=rawValue===null||rawValue===undefined||String(rawValue).trim()===""?"Missing":String(rawValue).trim();
        const v=groups.get(label)||{count:0,sums:{},validCounts:{},orderIds:new Set<string>()};
        v.count++;
        const orderField=datasetProfile.headers?.find((h:string)=>/(^|_)(order_id|invoice_id|transaction_id)($|_)/i.test(h));
        if(orderField&&r.raw?.[orderField]!==null&&r.raw?.[orderField]!==undefined&&String(r.raw[orderField]).trim()!=="")v.orderIds.add(String(r.raw[orderField]));
        (datasetProfile.numericColumns||[]).forEach((field:string)=>{
          const raw=r.raw?.[field];
          if(raw===null||raw===undefined||String(raw).trim()==="")return;
          const s=String(raw).trim();
          const n=Number((s.startsWith("(")&&s.endsWith(")")?"-"+s.slice(1,-1):s).replace(/[$,%\s,]/g,""));
          if(!Number.isFinite(n))return;
          v.sums[field]=(v.sums[field]||0)+n;
          v.validCounts[field]=(v.validCounts[field]||0)+1;
        });
        groups.set(label,v);
      });
      const grouped=[...groups.entries()].map(([name,v])=>({name,records:v.count,unique_orders:v.orderIds.size||v.count,metric_sum:Number((v.sums[datasetProfile.metric]||0).toFixed(2))}));
      dimensionSummary[key]=grouped.slice().sort((a,b)=>b.metric_sum-a.metric_sum).slice(0,30);
      dimensionMetricSummaries[key]={};
      (datasetProfile.numericColumns||[]).forEach((field:string)=>{
        dimensionMetricSummaries[key][field]=[...groups.entries()].map(([name,v])=>({
          name,records:v.count,unique_orders:v.orderIds.size||v.count,
          sum:Number((v.sums[field]||0).toFixed(2)),
          average:v.validCounts[field]?Number((v.sums[field]/v.validCounts[field]).toFixed(4)):null,
          valid_values:v.validCounts[field]||0
        })).sort((a,b)=>b.sum-a.sum).slice(0,100);
      });
    });
    return {
      records:filtered.length,
      date_min:filtered.some(r=>r.date.getTime()>0)?Math.min(...filtered.filter(r=>r.date.getTime()>0).map(r=>r.date.getTime())):null,
      date_max:filtered.some(r=>r.date.getTime()>0)?Math.max(...filtered.filter(r=>r.date.getTime()>0).map(r=>r.date.getTime())):null,
      distinct_orders:orderField?new Set(filtered.map(r=>r.raw?.[orderField]).filter(nonEmpty).map(String)).size:null,
      distinct_customers:customerField?new Set(filtered.map(r=>r.raw?.[customerField]).filter(nonEmpty).map(String)).size:null,
      distinct_products:new Set(filtered.map(r=>r.product)).size,
      total_sales:Number(filtered.reduce((a,r)=>a+r.sales,0).toFixed(2)),
      total_units:filtered.reduce((a,r)=>a+r.qty,0),
      total_cost:Number(filtered.reduce((a,r)=>a+r.cost,0).toFixed(2)),
      dataset_profile:datasetProfile,numeric_summary:numericSummary,dimension_summary:dimensionSummary,dimension_metric_summaries:dimensionMetricSummaries,correlations,column_quality:columnQuality,duplicate_rows:duplicateRows,duplicate_ids:{order_field:orderField,order_repeats:repeatedCount(orderField),customer_field:customerField,customer_repeats:repeatedCount(customerField)},transaction_totals:transactionTotals,customer_totals:customerTotals,
      groups:{category:summarize("category"),product:summarize("product"),customer:datasetProfile.kind==="Retail / sales"?summarize("customer"):[],city:datasetProfile.kind==="Retail / sales"?summarize("city"):[],month:summarize("month")}
    };
  },[filtered,datasetProfile]);

  async function clearChatHistory() {
    if(!confirm("Clear your saved InsightPeer conversation from this account and this browser?"))return;
    try {
      const response=await fetch("/api/chat/history",{method:"DELETE",credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Could not clear conversation history.");
      setChatHistory([]);
      const userId=authSession?.user?.id;
      if(userId){try{localStorage.removeItem("pulse-chat-history-v1:"+userId);}catch{}}
      setNotice("Conversation history cleared from your InsightPeer account.");
    } catch(error:any) {
      setNotice(error.message||"Could not clear conversation history.");
    }
  }

  async function askPulse(question?:string) {
    const q=(question??chatInput).trim(); if(!q||chatBusy) return;
    const previousUser=[...chatHistory].reverse().find(m=>m.role==="user");
    const previousAssistant=[...chatHistory].reverse().find(m=>m.role==="assistant");
    if(previousUser?.content===q&&(previousAssistant?.chart||previousAssistant?.charts?.length)){
      setChatInput("");
      setChatHistory(prev=>[...prev,{id:Date.now(),role:"assistant",content:"This exact chart request was already added to your dashboard. Change the question or filters if you want a different result.",createdAt:new Date().toISOString()}]);
      return;
    }
    const userMsg={id:Date.now(),role:"user",content:q,createdAt:new Date().toISOString()};
    setChatHistory(prev=>[...prev,userMsg]);setChatInput("");setChatBusy(true);
    try {
      const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        question:q,rows:[],profile:datasetProfile,semanticModel,savedAnalyses:savedAnalyses.slice(0,10),
        analysis:chatAnalysis,dataset,history:chatHistory.slice(-8).map(m=>({role:m.role,content:m.content}))
      })});
      const data=await response.json(); if(!response.ok) throw new Error(data.error||"The assistant could not answer this question.");
      const assistantMsg={id:Date.now()+1,role:"assistant",content:data.answer,createdAt:new Date().toISOString(),chart:data.chart||null,charts:data.charts||null,insight:data.insight||"",evidence:data.evidence||null};
      setChatHistory(prev=>[...prev,assistantMsg]);
    } catch(e:any) {
      setChatHistory(prev=>[...prev,{id:Date.now()+2,role:"assistant",content:e.message||"Something went wrong.",createdAt:new Date().toISOString()}]);
    } finally {setChatBusy(false);}
  }

  function createCleaningPreview() {
    try {
      const rawRows=rows.map(row=>row.raw||{});
      const preview=previewCleaning(rawRows,cleaningOperation,cleaningField);
      setCleaningPreview(preview);
      setNotice("Preview ready. Original data has not been changed.");
    } catch(error:any) { setNotice(error.message||"Could not preview this cleaning operation."); }
  }

  async function applyCleaningPreview() {
    if(!cleaningPreview||cleaningBusy)return;
    if(!currentDatasetId){setNotice("Save this uploaded dataset to your workspace before applying a cleaning operation.");return;}
    setCleaningBusy(true);
    try {
      const raw=cleaningPreview.rows as RowData[];
      if(!raw.length)throw new Error("This cleaning operation would remove every record. No changes were saved.");
      const profile=profileDataset(raw,dataset);
      const normalized=raw.map((row,i)=>normalizeRow(row,i,profile.metric)).filter(Boolean) as Order[];
      const response=await fetch("/api/datasets",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({datasetId:currentDatasetId,name:dataset,fileName:dataset,contentType:"application/json",records:raw,profile})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"The cleaned dataset version could not be saved.");
      profile.rowCount=normalized.length;
      setRows(normalized);setDatasetProfile(profile);setDatasetVersion(Number(data.version)||null);
      setDatasetVersions(prev=>[{version:Number(data.version),rowCount:normalized.length,createdAt:new Date().toISOString()},...prev.filter(v=>Number(v.version)!==Number(data.version))].slice(0,50));
      setCleaningPreview(null);
      fetch("/api/datasets?list=1",{credentials:"same-origin"}).then(r=>r.json()).then(data=>setSavedDatasets(Array.isArray(data.datasets)?data.datasets:[])).catch(()=>{});
      setNotice("Saved cleaned data as version "+data.version+". The previous version is still available in version history.");
    } catch(error:any) {setNotice(error.message||"Could not apply this cleaning operation.");}
    finally {setCleaningBusy(false);}
  }

  async function restoreDatasetVersion(version:number) {
    if(!version||restoringVersion)return;
    setRestoringVersion(true);
    try {
      const versionQuery=new URLSearchParams({version:String(version)});
      if(currentDatasetId)versionQuery.set("datasetId",currentDatasetId);
      const response=await fetch("/api/datasets?"+versionQuery.toString(),{credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok||!data.dataset)throw new Error(data.error||"That dataset version could not be restored.");
      const saved=data.dataset;
      const profile=profileDataset(saved.records,saved.fileName||saved.name);
      const restoredRows=saved.records.map((row:any,i:number)=>normalizeRow(row,i,profile.metric)).filter(Boolean) as Order[];
      if(!restoredRows.length)throw new Error("This saved dataset version has no readable rows.");
      profile.rowCount=restoredRows.length;
      setDatasetProfile(profile);setRows(restoredRows);setDataset(saved.name||saved.fileName||"Saved dataset");setCurrentDatasetId(saved.id||currentDatasetId);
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

  async function deleteSavedDataset() {
    if(!currentDatasetId || restoringVersion) return;
    if(!confirm("Delete this dataset and all of its saved versions? This cannot be undone.")) return;
    setRestoringVersion(true);
    try {
      const response=await fetch("/api/datasets?datasetId="+encodeURIComponent(currentDatasetId),{method:"DELETE",credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Could not delete this dataset.");
      const refreshed=await fetch("/api/datasets?list=1",{credentials:"same-origin"});
      const library=await refreshed.json();
      const next=Array.isArray(library.datasets)?library.datasets:[];
      setSavedDatasets(next);
      if(next.length) { setRestoringVersion(false); await restoreSavedDataset(next[0].id); }
      else {
        setRows(demo);setDataset("Demo commerce dataset");setCurrentDatasetId(null);setDatasetVersion(null);setDatasetVersions([]);
        setDatasetProfile({kind:"Retail / sales",metric:"Sales",numericColumns:["sales"],categoricalColumns:["category","product"],dimensionColumns:["category","product"],headers:["sales","date","category","product"],dateColumn:"date",rowCount:demo.length});
      }
      setNotice("Dataset deleted from your InsightPeer workspace.");
    } catch(error:any) { setNotice(error.message||"Could not delete this dataset."); }
    finally { setRestoringVersion(false); }
  }

  async function restoreSavedDataset(datasetId:string) {
    if(!datasetId||restoringVersion||datasetId===currentDatasetId)return;
    setRestoringVersion(true);
    try {
      const response=await fetch("/api/datasets?datasetId="+encodeURIComponent(datasetId),{credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok||!data.dataset)throw new Error(data.error||"That saved dataset could not be restored.");
      const saved=data.dataset;
      const profile=profileDataset(saved.records,saved.fileName||saved.name);
      const restoredRows=saved.records.map((row:any,i:number)=>normalizeRow(row,i,profile.metric)).filter(Boolean) as Order[];
      if(!restoredRows.length)throw new Error("This saved dataset has no readable rows.");
      profile.rowCount=restoredRows.length;
      setDatasetProfile(profile);setRows(restoredRows);setDataset(saved.name||saved.fileName||"Saved dataset");
      setCurrentDatasetId(saved.id);setDatasetVersions(Array.isArray(saved.versions)?saved.versions:[]);
      setDatasetVersion(Number(saved.version)||null);
      setRange("All time");setCategory("All categories");setStatusFilter("All statuses");setSearch("");
      setNotice("Loaded "+restoredRows.length.toLocaleString()+" records from "+(saved.name||saved.fileName||"your saved dataset")+".");
    } catch(error:any) {
      setNotice(error.message||"Could not load this saved dataset.");
    } finally {
      setRestoringVersion(false);
    }
  }

  function exportRows() {
    const headers=datasetProfile.headers?.length?datasetProfile.headers:["id","date","category","metric"];
    const csv=[headers.map((v:string)=>'"'+String(v).replace(/"/g,'""')+'"').join(","),...filtered.map(r=>headers.map((h:string)=>'"'+String(r.raw?.[h]??"").replace(/"/g,'""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="insightpeer_filtered_dataset.csv";a.click();URL.revokeObjectURL(url);
  }

  async function deleteAnalysisSnapshot(snapshotId:string) {
    if(!confirm("Delete this saved analysis from your InsightPeer account?")) return;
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
      setNotice(data.duplicate ? "This analysis was already saved moments ago. Kept the existing snapshot." : "Analysis saved to your InsightPeer account. You can access it after signing in on another device.");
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

  function exportAnalysisReport() {
    const report = {
      product: "InsightPeer",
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
    a.download = "insightpeer-analysis-report.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  if(authPending)return <main className="auth-loading"><div className="brand-name">InsightPeer<span>.</span></div><p>Checking your account…</p></main>;
  if(!authSession?.user)return <AuthScreen />;

  return <main className="shell">
    <aside className={sidebarOpen?"sidebar":"sidebar collapsed"}>
      <div className="brand"><div className="brand-mark"><Activity size={19}/></div>{sidebarOpen&&<div><div className="brand-name">InsightPeer<span>.</span></div><div className="brand-sub">DATA INTELLIGENCE</div></div>}</div>
      <div className="workspace-switch"><div className="workspace-avatar">P</div>{sidebarOpen&&<><div className="workspace-copy"><b>{workspaceName}</b><small>Private workspace</small></div><ChevronDown size={15}/></>}</div>
      {nav.map((item,i)=><div key={item.label}>{item.section&&sidebarOpen&&<div className="nav-section">{item.section}</div>}<button className={"nav-item "+(active===item.label?"active":"")} onClick={()=>setActive(item.label)} title={item.label}><item.icon size={17}/>{sidebarOpen&&<span>{item.label}</span>}{sidebarOpen&&active===item.label&&<span className="nav-dot"/>}</button></div>)}
      <div className="sidebar-bottom"><button className="nav-item"><Settings2 size={17}/>{sidebarOpen&&"Settings"}</button><button className="nav-item"><LifeBuoy size={17}/>{sidebarOpen&&"Help & support"}</button><div className="profile"><div className="profile-avatar">{String(authSession?.user?.name||authSession?.user?.email||"P").slice(0,1).toUpperCase()}</div>{sidebarOpen&&<div style={{minWidth:0,flex:1}}><b>{authSession?.user?.name||"InsightPeer user"}</b><small>{authSession?.user?.email}</small></div>}<button className="icon-btn" title="Sign out" onClick={()=>authClient.signOut()}><LogOut size={15}/></button></div></div>
    </aside>
    <section className="main-area">
      <header className="topbar">
        <div className="top-left"><button className="icon-btn" onClick={()=>setSidebarOpen(!sidebarOpen)}><PanelLeftClose size={18}/></button><span className="crumb">Workspace</span><ChevronRight size={14}/><b>{active}</b></div>
        <div className="top-actions"><div className="searchbox"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search this dataset..."/><kbd>⌘ K</kbd></div><button className="chat-launch" onClick={()=>setChatOpen(true)}><Bot size={16}/> Ask Ivy</button><div className="top-menu-wrap"><button className={"icon-btn top-icon-button "+(notificationsOpen?"menu-active":"")} aria-label="Notifications" aria-expanded={notificationsOpen} title="Notifications" onClick={()=>{setNotificationsOpen(v=>!v);setAccountMenuOpen(false);}}><Bell size={17}/><i/></button>{notificationsOpen&&<div className="top-popover notification-popover"><div className="top-popover-title">Notifications</div><div className="empty-notifications"><Bell size={19}/><b>You are all caught up</b><span>There are no new notifications.</span></div></div>}</div><div className="top-menu-wrap"><button className={"avatar-small "+(accountMenuOpen?"menu-active":"")} aria-label="Account menu" aria-expanded={accountMenuOpen} title="Account menu" onClick={()=>{setAccountMenuOpen(v=>!v);setNotificationsOpen(false);}}>{String(authSession?.user?.name||authSession?.user?.email||"P").slice(0,1).toUpperCase()}</button>{accountMenuOpen&&<div className="top-popover account-popover"><div className="account-popover-user"><div className="profile-avatar">{String(authSession?.user?.name||authSession?.user?.email||"P").slice(0,1).toUpperCase()}</div><div><b>{authSession?.user?.name||"InsightPeer user"}</b><span>{authSession?.user?.email}</span></div></div><div className="top-popover-divider"/><div className="account-menu-note">Signed in to your private InsightPeer workspace.</div><button className="account-menu-item danger" onClick={async()=>{setAccountMenuOpen(false);await authClient.signOut();window.location.assign("/");}}><LogOut size={15}/> Sign out</button></div>}</div></div>
      </header>
      <div className="content">
        <div className="page-heading">
          <div><div className="eyebrow"><span className="live-dot"/> {datasetProfile.kind.toUpperCase()} <span className="eyebrow-divider">/</span> {dataset}</div><h1>{active==="Overview"?"Your data, understood.":active}</h1><p>Start with the overview, check the data quality, then explore trends or ask Ivy a question.</p></div>
          <div className="heading-actions">{savedDatasets.length>0&&<><label className="dataset-version-picker">Dataset <select aria-label="Switch saved dataset" value={currentDatasetId||""} disabled={restoringVersion} onChange={e=>restoreSavedDataset(e.target.value)}><option value="" disabled>Select dataset</option>{savedDatasets.map((item:any)=><option key={item.id} value={item.id}>{item.name} · {Number(item.rowCount).toLocaleString()} rows · {String(item.id).slice(0,6)}</option>)}</select></label><button className="secondary-btn" onClick={deleteSavedDataset} disabled={!currentDatasetId||restoringVersion} title="Delete selected dataset"><Trash2 size={15}/> Delete dataset</button></>}{datasetVersions.length>0&&<label className="dataset-version-picker">Version <select aria-label="Restore dataset version" value={datasetVersion??""} disabled={restoringVersion} onChange={e=>restoreDatasetVersion(Number(e.target.value))}>{datasetVersions.map(v=><option key={v.version} value={v.version}>v{v.version} · {Number(v.rowCount).toLocaleString()} rows</option>)}</select></label>}<button className="secondary-btn" onClick={()=>fileRef.current?.click()}><Upload size={15}/> Upload data</button><input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.json" hidden onChange={e=>{handleUpload(e.target.files?.[0]);e.currentTarget.value="";}}/><button className="secondary-btn" onClick={saveAnalysisSnapshot} disabled={savingAnalysis}><Bookmark size={15}/> {savingAnalysis?"Saving…":"Save analysis"}</button><button className="secondary-btn" onClick={exportAnalysisReport}><FileSpreadsheet size={15}/> Save report</button><button className="primary-btn" onClick={exportRows}><Download size={15}/> Export view</button></div>
        </div>
        {notice&&<div className="notice"><span>{notice}</span><button onClick={()=>setNotice("")} aria-label="Dismiss notification"><X size={14}/></button></div>}
        {active!=="Overview"&&<section className="page-workspace" style={{display:"grid",gap:18,marginTop:22}}>
          <div className="kpi-grid">
            {isRetailDataset?<><Kpi title="Sales" value={shortMoney(totalSales)} change="" positive={false} note="Current filters" icon={Wallet} tint="violet" spark={[]}/><Kpi title="Orders" value={totalOrders.toLocaleString()} change="" positive={false} note="Distinct order IDs" icon={ShoppingBag} tint="mint" spark={[]}/><Kpi title="Average order value" value={money(aov)} change="" positive={false} note="Sales divided by orders" icon={Target} tint="amber" spark={[]}/><Kpi title="Units" value={units.toLocaleString()} change="" positive={false} note="Quantity in selected records" icon={Boxes} tint="blue" spark={[]}/></>:<><Kpi title="Records" value={filtered.length.toLocaleString()} change="" positive={false} note="Rows in current selection" icon={FileSpreadsheet} tint="violet" spark={[]}/><Kpi title={primaryMetricLabel+" · total"} value={primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Detected measure total" icon={Activity} tint="mint" spark={[]}/><Kpi title={primaryMetricLabel+" · average"} value={(primaryMetricLabel==="Record count"?1:averagePrimaryMetric).toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Average across records" icon={Target} tint="amber" spark={[]}/><Kpi title={"Unique "+primaryDimensionLabel} value={new Set(filtered.map(r=>r.category)).size.toLocaleString()} change="" positive={false} note="Distinct dimension values" icon={Users} tint="blue" spark={[]}/></>}
          </div>
          {active==="Trends & metrics"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">TIME-SERIES ANALYSIS</div><h2>{primaryMetricLabel} over time</h2><p>Aggregated from the detected date field and primary measure. Undated records are excluded.</p><div style={{height:320,marginTop:18}}><ResponsiveContainer width="100%" height="100%"><AreaChart data={monthly}><CartesianGrid stroke="#292d3b"/><XAxis dataKey="month"/><YAxis/><Tooltip formatter={(v:any)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:2})}/><Area dataKey="sales" name={primaryMetricLabel} stroke="#9b8afb" fill="#9b8afb" fillOpacity={.18}/></AreaChart></ResponsiveContainer></div><h3>Largest dimension groups</h3><div className="table-wrap"><table><thead><tr><th>Group</th><th>{primaryMetricLabel} total</th><th>Share</th></tr></thead><tbody>{categoryData.map(v=><tr key={v.name} onClick={()=>openGroupDrilldown(datasetProfile.dimensionColumns?.[0],v.name)} style={{cursor:"pointer"}} title="Click to inspect this group"><td>{v.name}</td><td>{v.value.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{totalSales?(v.value/totalSales*100).toFixed(1):"0.0"}%</td></tr>)}</tbody></table></div></div>}
          
          {selectedDrilldown&&<div className="panel" style={{padding:24,marginTop:18}} id="group-drilldown">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:12}}>
              <div><div className="panel-kicker">GROUP DRILL-DOWN</div><h2>{selectedDrilldown.field}: {selectedDrilldown.value}</h2><p>These are the original records for this group under the current filters. The source dataset has not been changed.</p></div>
              <button className="text-btn" onClick={()=>setSelectedDrilldown(null)}>Close</button>
            </div>
            <div className="kpi-grid" style={{marginTop:14}}>
              <Kpi title="Records" value={selectedDrilldown.recordCount.toLocaleString()} change="" positive={false} note="Rows in this group" icon={FileSpreadsheet} tint="violet" spark={[]}/>
              <Kpi title={primaryMetricLabel+" total"} value={selectedDrilldown.total.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note={selectedDrilldown.validCount.toLocaleString()+" valid numeric values"} icon={Activity} tint="mint" spark={[]}/>
              <Kpi title={primaryMetricLabel+" average"} value={selectedDrilldown.average.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Average per valid record" icon={Target} tint="amber" spark={[]}/>
              <Kpi title="Unique orders / customers" value={(selectedDrilldown.orders===null?"—":selectedDrilldown.orders.toLocaleString())+" / "+(selectedDrilldown.customers===null?"—":selectedDrilldown.customers.toLocaleString())} change="" positive={false} note="Distinct IDs in this group" icon={Users} tint="blue" spark={[]}/>
            </div>
            <div className="table-wrap" style={{marginTop:16}}><table><thead><tr>{(datasetProfile.headers||[]).map((field:string)=><th key={field}>{field}</th>)}</tr></thead><tbody>{selectedDrilldown.rows.slice(0,100).map((row:any,index:number)=><tr key={row.id||index}>{(datasetProfile.headers||[]).map((field:string)=><td key={field}>{String(row.raw?.[field]??"")}</td>)}</tr>)}</tbody></table></div>
            <small>Showing {Math.min(100,selectedDrilldown.rows.length).toLocaleString()} of {selectedDrilldown.rows.length.toLocaleString()} matching records.</small>
          </div>}
\n          {active==="Groups & segments"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">GROUP COMPARISON</div><h2>Records by {primaryDimensionLabel}</h2><p>Groups are compared using the detected primary measure, not assumed sales or revenue. Select a bar or group below to inspect its underlying records.</p><div style={{height:280,margin:"16px 0"}}><ResponsiveContainer width="100%" height="100%"><BarChart data={categoryData} onClick={(event:any)=>{const selected=event?.activePayload?.[0]?.payload?.name;if(selected!==undefined)openGroupDrilldown(primaryDimensionLabel,String(selected));}}><CartesianGrid stroke="#292d3b" vertical={false}/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis/><Tooltip formatter={(value:any)=>Number(value).toLocaleString(undefined,{maximumFractionDigits:2})}/><Bar dataKey="value" name={primaryMetricLabel} fill="#9b8afb" radius={[6,6,0,0]} cursor="pointer"/></BarChart></ResponsiveContainer></div><div className="table-wrap"><table><thead><tr><th>Group</th><th>Records</th><th>{primaryMetricLabel} total</th></tr></thead><tbody>{(chatAnalysis.dimension_summary[primaryDimensionLabel]||categoryData.map(v=>({name:v.name,records:0,metric_sum:v.value}))).map((v:any)=><tr key={v.name} onClick={()=>openGroupDrilldown(primaryDimensionLabel,v.name)} style={{cursor:"pointer"}} title="Click to inspect this group"><td>{v.name}</td><td>{v.records??"—"}</td><td>{Number(v.metric_sum??v.value??0).toLocaleString(undefined,{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div></div>}
          {active==="Measures & fields"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">NUMERIC FIELD PROFILE</div><h2>Detected measures</h2><p>Descriptive statistics are calculated from non-missing numeric values in the current selection.</p><div className="table-wrap"><table><thead><tr><th>Field</th><th>Count</th><th>Mean</th><th>Median</th><th>Min</th><th>Max</th><th>IQR outliers</th></tr></thead><tbody>{Object.entries(chatAnalysis.numeric_summary).map(([key,v]:any)=><tr key={key}><td>{key}</td><td>{v.count}</td><td>{Number(v.mean??0).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Number(v.median??0).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Number(v.min??0).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{Number(v.max??0).toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{v.iqr_outliers}</td></tr>)}</tbody></table></div><h3>Numeric correlations</h3><div className="table-wrap"><table><thead><tr><th>Field pair</th><th>Pearson r</th><th>Paired values</th></tr></thead><tbody>{Object.entries(chatAnalysis.correlations||{}).map(([key,v]:any)=><tr key={key}><td>{key}</td><td>{v.pearson_r??"Not defined"}</td><td>{v.pairs}</td></tr>)}</tbody></table></div></div>}
          {active==="Dimensions"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">DIMENSION PROFILE</div><h2>Detected categories and groups</h2><p>Values are aggregated by each recognized dimension. Personal identifiers are excluded from AI summaries.</p>{Object.entries(chatAnalysis.dimension_summary).map(([key,values]:any)=><div key={key} style={{marginTop:18}}><h3>{key}</h3><div className="table-wrap"><table><thead><tr><th>Value</th><th>Records</th><th>{primaryMetricLabel} total</th></tr></thead><tbody>{values.map((v:any)=><tr key={v.name}><td>{v.name}</td><td>{v.records}</td><td>{Number(v.metric_sum).toLocaleString(undefined,{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div></div>)}</div>}
          {active==="Explore data"&&<div className="panel" style={{padding:24}}>
            <div className="panel-kicker">DATA EXPLORER</div><h2>Uploaded records</h2>
            <p>{filtered.length.toLocaleString()} records match the current filters. The original uploaded columns are preserved.</p>
            <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"end",margin:"14px 0"}}>
              <label style={{display:"grid",gap:5,fontSize:11}}>Cleaning operation
                <select value={cleaningOperation} onChange={e=>{setCleaningOperation(e.target.value);setCleaningPreview(null);}} style={{minWidth:220,padding:9,borderRadius:8}}>
                  <option value="remove_exact_duplicates">Remove exact duplicate rows</option>
                  <option value="trim_text">Trim text whitespace</option>
                  <option value="standardize_blanks">Convert blank strings to null</option>
                  <option value="remove_missing_field">Remove rows missing a selected field</option>
                </select>
              </label>
              {cleaningOperation==="remove_missing_field"&&<label style={{display:"grid",gap:5,fontSize:11}}>Column
                <select value={cleaningField} onChange={e=>{setCleaningField(e.target.value);setCleaningPreview(null);}} style={{minWidth:180,padding:9,borderRadius:8}}>
                  <option value="">Choose column</option>{(datasetProfile.headers||[]).map((field:string)=><option key={field} value={field}>{field}</option>)}
                </select>
              </label>}
              <button className="secondary-btn compact" onClick={createCleaningPreview}>Preview changes</button>
              {cleaningPreview&&<><button className="primary-btn" disabled={cleaningBusy} onClick={applyCleaningPreview}>{cleaningBusy?"Saving…":"Apply as new version"}</button><button className="text-btn" onClick={()=>setCleaningPreview(null)}>Discard preview</button></>}
              {datasetVersion&&datasetVersion>1&&<button className="text-btn" disabled={restoringVersion} onClick={()=>restoreDatasetVersion(datasetVersion-1)}>Undo by restoring v{datasetVersion-1}</button>}
            </div>
            {cleaningPreview&&<div style={{padding:12,background:"#f5f4ff",borderRadius:10,marginBottom:14,fontSize:12,color:"#33314a"}}>
              <b>Preview only. Your saved data is unchanged.</b>
              <div style={{display:"flex",gap:18,flexWrap:"wrap",marginTop:7}}><span>Before: {cleaningPreview.before.toLocaleString()} rows</span><span>After: {cleaningPreview.after.toLocaleString()} rows</span><span>Removed: {cleaningPreview.removedRows.toLocaleString()} rows</span><span>Changed: {cleaningPreview.changedRows.toLocaleString()} rows</span></div>
            </div>}
            <div className="table-wrap"><table><thead><tr>{(datasetProfile.headers||["id","date","category","metric"]).map((h:string)=><th key={h}>{h}</th>)}</tr></thead><tbody>{filtered.slice(0,100).map((r,i)=><tr key={r.id+i}>{(datasetProfile.headers||["id","date","category","metric"]).map((h:string)=><td key={h}>{String(r.raw?.[h]??"")}</td>)}</tr>)}</tbody></table></div>
            <small>Showing the first 100 records. Cleaning previews run against the complete loaded dataset, not just these displayed rows. Each applied change creates a new saved version; use version history to restore an earlier one.</small>
          </div>}
          {active==="Scenario analysis"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">SCENARIO ANALYSIS</div><h2>{primaryMetricLabel} sensitivity</h2><p>Apply a hypothetical percentage change to the current aggregate. This is a simple scenario, not a forecast.</p><label style={{display:"block",margin:"22px 0 8px"}}>Assumed change: {whatIf}%</label><input type="range" min="-50" max="100" step="1" value={whatIf} onChange={e=>setWhatIf(Number(e.target.value))} style={{width:"100%"}}/><div className="kpi-grid" style={{marginTop:18}}><Kpi title={"Current "+primaryMetricLabel} value={primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Current filtered data" icon={Activity} tint="violet" spark={[]}/><Kpi title="Scenario value" value={(primaryMetricTotal*(1+whatIf/100)).toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note="Assumes all else stays constant" icon={TrendingUp} tint="mint" spark={[]}/></div><p style={{marginTop:18}}>Estimated difference: <b>{(primaryMetricTotal*whatIf/100).toLocaleString(undefined,{maximumFractionDigits:2})}</b>. This does not model behavioral changes or external factors.</p></div>}
          {active==="Reports"&&<div className="panel" style={{padding:24}}><div className="panel-kicker">DATASET REPORT</div><h2>Analysis summary</h2><p>Summary of the current dataset and active filters.</p><div className="table-wrap"><table><tbody><tr><th>Dataset type</th><td>{datasetProfile.kind}</td></tr><tr><th>Records</th><td>{filtered.length.toLocaleString()}</td></tr><tr><th>Columns</th><td>{datasetProfile.fieldCount}</td></tr><tr><th>Primary measure</th><td>{primaryMetricLabel}</td></tr><tr><th>Numeric fields</th><td>{(datasetProfile.numericColumns||[]).join(", ")||"None"}</td></tr><tr><th>Dimensions</th><td>{(datasetProfile.dimensionColumns||[]).join(", ")||"None"}</td></tr><tr><th>Exact duplicate rows</th><td>{datasetProfile.quality?.duplicateRows??0}</td></tr><tr><th>Missing cells</th><td>{datasetProfile.quality?.missingCells??0} ({datasetProfile.quality?.missingPercent??0}%)</td></tr></tbody></table></div><button className="primary-btn" onClick={exportRows} style={{marginTop:18}}><Download size={15}/> Export filtered report</button></div>}

        </section>}
        {active==="Overview"&&<>
        <div className="toolbar"><div className="dataset-label"><span className="file-icon"><FileSpreadsheet size={16}/></span><span><b>{dataset}</b><small>{rows.length.toLocaleString()} rows · {categories.length} categories</small></span><span className="connected">● In this session</span></div><div className="toolbar-right"><span className="muted-label"><CalendarDays size={14}/> Period</span><select value={range} disabled={!datasetProfile.dateColumn} onChange={e=>setRange(e.target.value)}><option>All time</option><option>12 months</option><option>6 months</option><option>90 days</option><option>30 days</option></select><select value={category} onChange={e=>setCategory(e.target.value)}><option value="All categories">{isRetailDataset?"All categories":"All groups"}</option>{categories.map(c=><option key={c}>{c}</option>)}</select><button className="filter-btn" onClick={()=>setFiltersOpen(v=>!v)} aria-expanded={filtersOpen}><Filter size={15}/> Filters <ChevronDown size={13}/></button></div></div>
        {filtersOpen&&<div className="filter-popover">{datasetProfile.statusColumn&&<label>Filter by {datasetProfile.statusColumn}<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>All statuses</option>{[...new Set(rows.map(r=>r.status))].sort().map(v=><option key={v}>{v}</option>)}</select></label>}<button className="secondary-btn compact" onClick={()=>{setStatusFilter("All statuses");setCategory("All categories");setSearch("");setRange("All time");}}>Clear filters</button><button className="text-btn" onClick={()=>setFiltersOpen(false)}>Done</button></div>}
        <div className="panel" style={{marginBottom:15,padding:"13px 16px"}}>
          <div className="panel-kicker">YOUR DATASET AT A GLANCE</div>
          <div style={{display:"flex",gap:22,flexWrap:"wrap",marginTop:8,fontSize:11,color:"#b9bdcb"}}>
            <span><b style={{color:"#eef0f7"}}>Type:</b> {datasetProfile.kind}</span><span><b style={{color:"#eef0f7"}}>Rows:</b> {filtered.length.toLocaleString()}</span><span><b style={{color:"#eef0f7"}}>Columns:</b> {datasetProfile.fieldCount||datasetProfile.headers?.length||"—"}</span><span><b style={{color:"#eef0f7"}}>Primary measure:</b> {primaryMetricLabel}</span><span><b style={{color:"#eef0f7"}}>Date field:</b> {datasetProfile.dateColumn||"Not detected"}</span><span><b style={{color:"#eef0f7"}}>Status field:</b> {datasetProfile.statusColumn||"Not detected"}</span>
          </div>
          <div style={{fontSize:10,color:"#858b9d",marginTop:7}}>Numeric fields: {(datasetProfile.numericColumns||[]).join(", ")||"None detected"} · Dimensions: {(datasetProfile.dimensionColumns||[]).join(", ")||"None detected"}</div><div style={{fontSize:10,color:"#858b9d",marginTop:5}}>Data quality: {datasetProfile.quality?.duplicateRows??0} exact duplicate rows · {datasetProfile.quality?.missingCells??0} missing cells ({datasetProfile.quality?.missingPercent??0}%)</div>
        </div>
        <div className="section-line"><span>KEY NUMBERS</span><span className="updated">Based on the current filters</span></div>
        <div className="kpi-grid">
          {isRetailDataset?<><Kpi title="Total sales" value={shortMoney(totalSales)} change="" positive={false} note="Current selection" icon={Wallet} tint="violet" spark={[]}/><Kpi title="Orders / records" value={totalOrders===null?filtered.length.toLocaleString()+" rows":totalOrders.toLocaleString()} change="" positive={false} note={totalOrders===null?"Order ID not detected":"Distinct order IDs"} icon={ShoppingBag} tint="mint" spark={[]}/><Kpi title={orderField?"Average order value":"Average per record"} value={orderField?money(aov):money(averagePrimaryMetric)} change="" positive={false} note={orderField?"Summed line items per order":"No order identifier found"} icon={Target} tint="amber" spark={[]}/><Kpi title={hasCost?"Gross profit":"Units / records"} value={hasCost?shortMoney(profit):unitsField?units.toLocaleString():filtered.length.toLocaleString()} change="" positive={false} note={hasCost?"Based on supplied cost field":unitsField?"Quantity or unit count":"Uploaded records"} icon={hasCost?TrendingUp:Boxes} tint="blue" spark={[]}/></>:<><Kpi title="Records" value={filtered.length.toLocaleString()} change="" positive={false} note="Rows in current selection" icon={FileSpreadsheet} tint="violet" spark={[]}/><Kpi title={primaryMetricLabel+" · total"} value={primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note={primaryMetricLabel==="Record count"?"Count of uploaded records":"Sum of valid source values"} icon={Activity} tint="mint" spark={[]}/><Kpi title={primaryMetricLabel+" · average"} value={averagePrimaryMetric.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note={"Average of "+primaryValues.length.toLocaleString()+" valid values"} icon={Target} tint="amber" spark={[]}/><Kpi title={customerCount===null?"Distinct "+primaryDimensionLabel:"Unique customers"} value={(customerCount===null?new Set(filtered.map(r=>r.category)).size:customerCount).toLocaleString()} change="" positive={false} note={customerCount===null?"Distinct dimension values":"From detected customer IDs"} icon={Users} tint="blue" spark={[]}/></>}
        </div>
        {investigation&&<div className="panel" style={{marginTop:18,padding:22}}>
          <div className="panel-head"><div><div className="panel-kicker">INSIGHTPEER INVESTIGATION · DESCRIPTIVE ANALYSIS</div><h2>What changed, and where?</h2><p>Compares the latest {investigation.periodDays} days with the preceding {investigation.periodDays} days. Uses {investigation.metric} grouped by {investigation.groupBy}.</p></div><span className="chart-type-label">30-DAY COMPARISON</span></div>
          <div className="kpi-grid" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))",marginTop:14}}>
            <Kpi title="Previous period" value={investigation.previous.total.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note={new Date(investigation.previous.start).toLocaleDateString()+" – "+new Date(investigation.previous.end).toLocaleDateString()} icon={CalendarDays} tint="violet" spark={[]}/>
            <Kpi title="Latest period" value={investigation.current.total.toLocaleString(undefined,{maximumFractionDigits:2})} change="" positive={false} note={new Date(investigation.current.start).toLocaleDateString()+" – "+new Date(investigation.current.end).toLocaleDateString()} icon={Activity} tint="mint" spark={[]}/>
            <Kpi title="Net change" value={(investigation.change>0?"+":"")+investigation.change.toLocaleString(undefined,{maximumFractionDigits:2})} change={investigation.changePercent===null?"% unavailable":(investigation.changePercent>0?"+":"")+investigation.changePercent.toFixed(1)+"%"} positive={investigation.change>=0} note="Period-over-period difference" icon={TrendingUp} tint="amber" spark={[]}/>
          </div>
          <h3 style={{marginTop:20}}>Largest group contributions</h3>
          <div className="table-wrap"><table><thead><tr><th>{investigation.groupBy}</th><th>Previous</th><th>Latest</th><th>Contribution to change</th></tr></thead><tbody>
            {investigation.drivers.map((driver:any)=><tr key={driver.name}><td>{driver.name}</td><td>{driver.previous.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td>{driver.current.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td style={{color:driver.contribution>=0?"#64c7b5":"#f28c9d"}}>{driver.contribution>0?"+":""}{driver.contribution.toLocaleString(undefined,{maximumFractionDigits:2})}{driver.contributionShare===null?"":" ("+driver.contributionShare.toFixed(1)+"% of net change)"}</td></tr>)}
          </tbody></table></div>
          <p style={{fontSize:11,color:"#9298aa",marginTop:12}}>{investigation.method} The analysis excludes records without a valid date or numeric measure. Dashboard date-range selection does not change these comparison windows; category, status and search filters do.</p>
        </div>}
        <div className="grid-main">
          <div className="panel revenue-panel">
            <div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"REVENUE OVER TIME":(primaryMetricLabel+" OVER TIME").toUpperCase()}</div><h2>{isRetailDataset?"Sales performance":"Measure trend"}</h2><p>Track how {isRetailDataset?"sales":primaryMetricLabel} changes across the selected period.</p></div><div className="panel-actions"><select value={metric} onChange={e=>setMetric(e.target.value)}><option>Sales</option><option>Orders</option></select><button className="dots">···</button></div></div>
            <div className="chart-legend"><span><i className="legend-violet"/> {isRetailDataset?"Sales":primaryMetricLabel}</span><span><i className="legend-mint"/> Orders</span></div>
            <div className="revenue-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={monthly} margin={{top:10,right:8,left:0,bottom:0}}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9B8AFB" stopOpacity={.28}/><stop offset="95%" stopColor="#9B8AFB" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#292B38" vertical={false}/><XAxis dataKey="month" tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false}/><YAxis tickFormatter={v=>metric==="Sales"?shortMoney(v):v} tick={{fill:"#85899B",fontSize:11}} axisLine={false} tickLine={false} width={54}/><Tooltip contentStyle={{background:"#171923",border:"1px solid #343747",borderRadius:12,color:"#fff"}} formatter={(v:any)=>metric==="Sales"?money(v):v}/>{metric==="Sales"?<Area type="monotone" dataKey="sales" stroke="#9B8AFB" strokeWidth={2.5} fill="url(#salesFill)" activeDot={{r:5,fill:"#B5A9FF"}}/>:<Line type="monotone" dataKey="orders" stroke="#64C7B5" strokeWidth={2.5} dot={false} activeDot={{r:5}}/>}</ComposedChart></ResponsiveContainer></div>
            <div className="chart-foot"><span>Showing {filtered.length.toLocaleString()} records in current view</span><span className="chart-link" onClick={()=>setActive("Trends & metrics")}>View sales report <ChevronRight size={13}/></span></div>
          </div>
          <div className="panel insight-panel">
            <div className="panel-head"><div><div className="panel-kicker">QUICK FINDINGS</div><h2>What stands out</h2><p>Calculated from the data currently shown.</p></div><div className="signal-icon"><Sparkles size={17}/></div></div>
            <div className="insight-list">{insights.map((v,i)=><div className="insight" key={i}><div className={"insight-number n"+i}>{i===0?<TrendingUp size={15}/>:i===1?<Package size={15}/>:<CircleHelp size={15}/>}</div><div><b>{["Category leader","Product highlight","Data opportunity"][i]}</b><p>{v}</p></div></div>)}</div>
            <button className="text-btn" onClick={()=>setActive("Explore data")}>Explore insights <ChevronRight size={14}/></button>
          </div>
        </div>
        <div className="grid-bottom">
          <div className="panel category-panel"><div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"SALES MIX":"GROUP BREAKDOWN"}</div><h2>{isRetailDataset?"Where sales come from":"How the measure is distributed"}</h2><p>{isRetailDataset?"Category contribution to total sales.":"Distribution across the detected dimension."}</p></div><button className="dots">···</button></div><div className="category-content"><div className="donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={88} paddingAngle={3} stroke="none">{categoryData.map((v,i)=><Cell key={v.name} fill={palette[i%palette.length]}/>)}</Pie><Tooltip formatter={(v:any)=>isRetailDataset?money(Number(v)):Number(v).toLocaleString(undefined,{maximumFractionDigits:2})}/></PieChart></ResponsiveContainer><div className="donut-center"><b>{isRetailDataset?shortMoney(totalSales):primaryMetricTotal.toLocaleString(undefined,{maximumFractionDigits:2})}</b><small>{isRetailDataset?"Total sales":primaryMetricLabel}</small></div></div><div className="category-legend">{categoryData.slice(0,5).map((v,i)=><div className="legend-row" key={v.name}><span><i style={{background:palette[i%palette.length]}}/>{v.name}</span><b>{totalSales?Math.round(v.value/totalSales*100):0}%</b></div>)}</div></div></div>
          <div className="panel product-panel"><div className="panel-head"><div><div className="panel-kicker">{isRetailDataset?"PRODUCT PERFORMANCE":"GROUP PERFORMANCE"}</div><h2>{isRetailDataset?"Top-performing products":"Largest groups"}</h2><p>Ranked by {isRetailDataset?"sales":primaryMetricLabel} in the current selection.</p></div><button className="text-btn" onClick={()=>setActive("Measures & fields")}>View all <ChevronRight size={14}/></button></div><div className="product-list">{topProducts.slice(0,5).map((p,i)=><div className="product-row" key={p.name}><div className="product-rank">{String(i+1).padStart(2,"0")}</div><div className="product-info"><b>{p.name}</b><div className="bar-track"><div style={{width:(p.sales/Math.max(topProducts[0]?.sales||1,1)*100)+"%",background:palette[i%palette.length]}}/></div></div><div className="product-value"><b>{isRetailDataset?money(p.sales):p.sales.toLocaleString(undefined,{maximumFractionDigits:2})}</b><small>{isRetailDataset?p.units+" units":"aggregated records"}</small></div></div>)}</div></div>
        </div>
        <div className="panel orders-panel"><div className="panel-head"><div><div className="panel-kicker">RECENT DATA</div><h2>{isRetailDataset?"Recent orders":"Recent records"}</h2><p>A quick look at the latest records in this view.</p></div><button className="secondary-btn compact" onClick={()=>setActive("Trends & metrics")}>All transactions <ChevronRight size={14}/></button></div><div className="table-wrap"><table><thead><tr><th>{isRetailDataset?"ORDER / ID":"RECORD ID"}</th><th>DATE</th><th>{isRetailDataset?"CUSTOMER":"GROUP"}</th><th>LOCATION</th><th>{isRetailDataset?"PRODUCT":"DETAIL"}</th><th>STATUS</th><th className="align-right">{isRetailDataset?"SALES":primaryMetricLabel.toUpperCase()}</th></tr></thead><tbody>{recent.map((r,i)=><tr key={r.id+i}><td className="order-id">{r.id}</td><td>{r.date.getTime()>0?r.date.toLocaleDateString("en-US",{month:"short",day:"2-digit",year:"numeric"}):"Undated"}</td><td>{r.customer}</td><td>{r.city}</td><td>{r.product}</td><td><span className={"status "+(r.status==="Completed"?"complete":r.status==="Returned"?"returned":"pending")}>{r.status}</span></td><td className="align-right amount">{isRetailDataset?money(r.sales):r.sales.toLocaleString(undefined,{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div></div>
        {chatHistory.flatMap((m:any)=>m.role==="assistant"?(m.charts?.length?m.charts.map((chart:any,i:number)=>({...m,chart,id:String(m.id)+"-"+i})):m.chart?[m]:[]):[]).map((m:any)=><div className="panel ai-chart-panel" key={"chart-"+m.id}><div className="panel-head"><div><div className="panel-kicker">AI-GENERATED ANALYSIS</div><h2>{m.chart.title}</h2><p>{m.chart.description||"Built from the currently filtered dataset."}</p></div><span className="chart-type-label">{String(m.chart.chartType||"bar").toUpperCase()}</span></div><div className="ai-chart"><ResponsiveContainer width="100%" height="100%">{m.chart.chartType==="line"?<LineChart data={buildGeneratedChartData(m.chart,filtered)}><CartesianGrid stroke="#292d3b" vertical={false}/><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis tick={{fill:"#858b9d",fontSize:10}}/><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Line type="monotone" dataKey="value" stroke="#9b8afb" strokeWidth={2.5}/></LineChart>:m.chart.chartType==="area"?<AreaChart data={buildGeneratedChartData(m.chart,filtered)}><CartesianGrid stroke="#292d3b" vertical={false}/><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis tick={{fill:"#858b9d",fontSize:10}}/><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Area type="monotone" dataKey="value" stroke="#9b8afb" fill="#9b8afb" fillOpacity={0.2}/></AreaChart>:m.chart.chartType==="scatter"?<ScatterChart><CartesianGrid stroke="#292d3b"/><XAxis type="number" dataKey="x" name={m.chart.scatterXField||"Average unit price"} tick={{fill:"#a0a5b5",fontSize:10}}/><YAxis type="number" dataKey="y" name={m.chart.scatterYField||"Units sold"} tick={{fill:"#858b9d",fontSize:10}}/><Tooltip cursor={{strokeDasharray:"3 3"}} formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/><Scatter data={buildGeneratedChartData(m.chart,filtered)} fill="#9b8afb"/></ScatterChart>:m.chart.chartType==="pie"?<PieChart><Pie data={buildGeneratedChartData(m.chart,filtered)} dataKey="value" nameKey="name" outerRadius={105} label={(entry:any)=>{const values=buildGeneratedChartData(m.chart,filtered);const total=values.reduce((s:number,v:any)=>s+v.value,0);return entry.name+" "+(total?((entry.value/total)*100).toFixed(1):"0")+"%";}}>{buildGeneratedChartData(m.chart,filtered).map((v:any,i:number)=><Cell key={v.name} fill={palette[i%palette.length]}/>)}</Pie><Tooltip formatter={(value:any,name:any)=>name==="Units sold"?Number(value).toLocaleString():(isRetailDataset?money(Number(value)):Number(value).toLocaleString(undefined,{maximumFractionDigits:2}))}/></PieChart>:<BarChart layout={m.chart.orientation==="horizontal"?"vertical":"horizontal"} data={buildGeneratedChartData(m.chart,filtered)} margin={{top:10,right:18,left:12,bottom:10}}><CartesianGrid stroke="#292d3b" vertical={m.chart.orientation==="horizontal"} horizontal={m.chart.orientation!=="horizontal"}/>{m.chart.orientation==="horizontal"?<><XAxis type="number" tick={{fill:"#858b9d",fontSize:10}}/><YAxis type="category" dataKey="name" width={150} tick={{fill:"#a0a5b5",fontSize:10}}/></>:<><XAxis dataKey="name" tick={{fill:"#a0a5b5",fontSize:10}} axisLine={false} tickLine={false}/><YAxis tick={{fill:"#858b9d",fontSize:10}} axisLine={false} tickLine={false}/></>}<Tooltip contentStyle={{background:"#171923",border:"1px solid #343747",borderRadius:12}}/><Bar dataKey="value" fill="#9b8afb" radius={m.chart.orientation==="horizontal"?[0,6,6,0]:[6,6,0,0]}/></BarChart>}</ResponsiveContainer></div><div className="chart-explanation"><b>Insight &amp; interpretation</b><p>{m.insight||m.chart.description||"Review the displayed pattern against the selected date range and filters."}</p><small>Chart data is recalculated from the current dashboard filters.</small>{m.chart.trace&&<div style={{marginTop:9,paddingTop:9,borderTop:"1px solid #303342",fontSize:10,color:"#aeb3c2"}}><b style={{color:"#e5e7ef"}}>Calculation details:</b> {m.chart.trace.method}. {m.chart.trace.sourceFields?.length?"Measure: "+m.chart.trace.sourceFields.join(", ")+". ":""}{m.chart.trace.groupField?"Grouped by: "+m.chart.trace.groupField+". ":""}Based on {Number(m.chart.trace.recordsConsidered||0).toLocaleString()} records using current dashboard filters.</div>}</div></div>)}
        <footer><span>InsightPeer · Analytics workspace</span><span>Numbers are based on the selected dataset and filters. Verify source definitions before making business decisions.</span></footer>
        </>}
      </div>
    </section>
  
    {chatOpen&&<div className="chat-overlay">
      <div className="chat-backdrop" onClick={()=>setChatOpen(false)}></div>
      <aside className="chat-drawer">
        <div className="chat-header"><div className="chat-brand"><div className="chat-brand-icon"><Bot size={18}/></div><div><b>Ask Ivy</b><small>AI data analyst · {dataset}</small></div></div><div className="chat-header-actions"><button title="Clear chat history" onClick={clearChatHistory}><Trash2 size={16}/></button><button onClick={()=>setChatOpen(false)}><X size={18}/></button></div></div>
        <div className="chat-context"><Sparkles size={14}/> Answers use detected fields and your current dataset filters.</div>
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
          {chatHistory.length===0&&<div className="chat-welcome"><div className="chat-welcome-icon"><Sparkles size={23}/></div><h3>What would you like to understand?</h3><p>Ask about performance, compare groups, find patterns, or request a chart. I'll explain the result and show the data behind it.</p><div className="prompt-chips">{(isRetailDataset?["Which category drives the most sales?","Show monthly sales trend","Compare sales by city","Which products need attention?","Explain average order value"]:["Summarize this dataset","Which groups have the highest average "+primaryMetricLabel+"?","Show the distribution of "+primaryMetricLabel,"Which numeric fields are correlated?","Find missing values and outliers"]).map(q=><button key={q} onClick={()=>askPulse(q)}>{q}<ChevronRight size={13}/></button>)}</div></div>}
          {chatHistory.map((m:any)=><div className={"chat-message "+m.role} key={m.id}><div className="message-avatar">{m.role==="assistant"?<Bot size={15}/>:<span>You</span>}</div><div className="message-body"><div className="message-role">{m.role==="assistant"?"IVY":"YOU"} <span>{new Date(m.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</span></div><p>{m.content}</p>{m.evidence&&<div className="message-evidence"><span>Evidence</span><small>{m.evidence.recordsConsidered?.toLocaleString()} records · {m.evidence.metric?.sourceColumn ? m.evidence.metric.sourceColumn+" · "+m.evidence.metric.aggregation : "No defined metric"} · {m.evidence.reportingTimeZone || "Timezone not set"}</small>{m.evidence.metric&&!m.evidence.metric.approved&&<small>Detected field only. Business definition not yet approved.</small>}</div>}{m.chart&&<button className="inline-chart-btn" onClick={()=>{setChatOpen(false);document.querySelector(".ai-chart-panel")?.scrollIntoView({behavior:"smooth",block:"start"});}}> <TrendingUp size={14}/> Show chart on dashboard</button>}</div></div>)}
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
