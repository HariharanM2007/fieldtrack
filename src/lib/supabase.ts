import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

// Project URL and anon (public) key from Supabase > Project Settings > API.
// The anon key is designed to be shipped inside the app; what it can access is
// controlled by the Row Level Security policies in supabase/schema.sql.
const SUPABASE_URL = 'https://aqwrhmaiqxzjsuqfncfc.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxd3JobWFpcXh6anN1cWZuY2ZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5NDE5ODIsImV4cCI6MjExMDUxNzk4Mn0.ZNHC64g7imcZ5Ps5i_ZVBx-4rbIeCbPv4-lzHj-pkLo';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false }, // we don't use Supabase Auth (username-only login)
});
