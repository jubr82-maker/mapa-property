import { createClient } from "@supabase/supabase-js";
import { reglagesSupabase } from "@/lib/supabase-reglages";

export const supabaseServer = () => {
  const { url, cle, global } = reglagesSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return createClient(url, cle, { auth: { persistSession: false }, global });
};
