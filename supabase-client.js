import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
export const supabase = createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}});

window.SHSupportGetClient=()=>supabase;

/* Steady Hands shared support reporting (safe diagnostic categories only). */
;(()=>{if(window.SHSupport||window.__shSupportLoading)return;window.__shSupportLoading=true;const s=document.createElement('script');s.src='/support-reporter.js?v=20261229-support-v1';s.async=true;s.onerror=()=>{window.__shSupportLoading=false};(document.head||document.documentElement)?.appendChild?.(s)})();
