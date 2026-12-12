
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://jcsztnlesclpgsyddjzj.supabase.co";
const supabaseKey = "sb_publishable_dmrJ6snryJijIKea4XMZ7Q_2vc--QqX";

export const supabase = createClient(supabaseUrl, supabaseKey);
