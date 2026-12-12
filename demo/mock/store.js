// デモ用：Firebase の代わりに、このブラウザの中（localStorage）に保存するだけの仮の仕組み
let mem={};
export const load=k=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):null}catch(e){return mem[k]??null}};
export const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){mem[k]=v}};
export const wait=(ms=120)=>new Promise(r=>setTimeout(r,ms));
