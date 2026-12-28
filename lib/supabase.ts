import { createClient } from "@supabase/supabase-js";
import { reglagesSupabase } from "@/lib/supabase-reglages";

const { url, cle, global } = reglagesSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export const supabase = createClient(url, cle, { auth: { persistSession: false }, global });
