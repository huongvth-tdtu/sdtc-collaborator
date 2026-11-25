import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://slulavugmuwnctgguhzk.supabase.co';

const supabaseKey = 'sb_publishable_rhkNo0rg6ql6-_Y5vL9SbQ_asfz8e-6';

export const supabase = createClient(supabaseUrl, supabaseKey);
