import {load,save,wait} from './store.js';
// Firestore のルール（firestore.rules）と同じ決まりを、ここでもまねしています
const db=()=>load('demo-fs')||{};
const me=()=>{const c=load('demo-cu');return c?c.uid:null};
const deny=()=>{throw Object.assign(new Error('Missing or insufficient permissions.'),{code:'permission-denied'})};
const canRead=(p,d)=>{const s=p.split('/'),u=me();
 if(s[0]==='users')return s[1]===u;
 if(s[0]==='public'||s[0]==='profiles')return true;
 if(s[0]==='follows')return !!u&&!!d&&(d.from===u||d.to===u);
 if(s[0]==='stats')return !!u; // デモ版では、ログインした人はだれでも管理者として数字を見られる
 return false};
const canWrite=(p,v)=>{const u=me(),all=db(),s=p.split('/'),old=all[p];if(!u)return false;
 if(s[0]==='users')return s[1]===u;
 if(s[0]==='stats')return s[1]===u&&!!v&&(!old||v.first===old.first);
 if(s[0]==='profiles')return s[1]===u&&!!v&&typeof v.name==='string'&&v.name.length>0&&v.name.length<=30&&(!('icon' in v)||typeof v.icon==='string'&&v.icon.length<60000);
 if(s[0]==='public'&&s.length===2)return (!old||old.owner===u)&&(!v||v.owner===u);
 if(s[0]==='public'&&s[2]==='ex'){const par=all['public/'+s[1]];return !!par&&par.owner===u}
 if(s[0]==='follows'){
  if(!v)return !!old&&(old.from===u||old.to===u);                       // delete
  if(old)return old.from===u&&v.from===old.from&&v.to===old.to;          // update
  return v.from===u&&typeof v.to==='string'&&v.to!==u&&s[1]===u+'_'+v.to; // create
 }
 return false};
export const getFirestore=()=>({});
export const doc=(f,...p)=>p.join('/');
export const collection=(f,...p)=>p.join('/');
export const where=(f,op,v)=>({f,op,v});
export const orderBy=()=>null;export const limit=()=>null;
export const query=(c,...cons)=>({c,cons:cons.filter(Boolean)});
export const serverTimestamp=()=>Date.now();
export const getDoc=async p=>{await wait(60);const d=db()[p];if(p.split('/')[0]==='follows'?!canRead(p,d):!canRead(p))deny();return {exists:()=>!!d,data:()=>d}};
export const setDoc=async(p,v,o)=>{await wait(60);const a0=db();if(o&&o.merge&&a0[p])v={...a0[p],...v};if(!canWrite(p,v))deny();const a=db();a[p]=JSON.parse(JSON.stringify(v));save('demo-fs',a)};
export const deleteDoc=async p=>{await wait(30);const a=db();if(!a[p])return;if(!canWrite(p))deny();delete a[p];save('demo-fs',a)};
export const getDocs=async q=>{await wait(60);
 const c=typeof q==='string'?q:q.c,cons=typeof q==='string'?[]:q.cons,a=db(),pre=c+'/';
 let docs=Object.keys(a).filter(k=>k.startsWith(pre)&&!k.slice(pre.length).includes('/')).map(k=>({id:k.slice(pre.length),path:k,d:a[k]}));
 for(const w of cons)docs=docs.filter(x=>w.op==='=='?x.d[w.f]===w.v:w.op==='in'?w.v.includes(x.d[w.f]):true);
 for(const x of docs)if(!canRead(x.path,x.d))deny(); // Firestore と同じく、読めない文書が混ざる問い合わせは拒否
 if(c==='public')docs.sort((x,y)=>(y.d.updatedAt||0)-(x.d.updatedAt||0));
 return {docs:docs.map(x=>({id:x.id,data:()=>x.d}))}};

export const getCountFromServer=async q=>{const r=await getDocs(q);return {data:()=>({count:r.docs.length})}};
