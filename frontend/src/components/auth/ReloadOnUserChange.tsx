"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { shouldReloadForUserChange } from "@/lib/signed-in-user";

/**
 * ログインしている人が変わったら、画面ごと読み込み直す。
 * キャッシュ・入力欄・届いていない返事を、次の人に引き継がないため。
 * 別のタブでのログアウトもここに届く
 */
export function ReloadOnUserChange() {
  useEffect(() => {
    let previousId: string | null = null;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentId = session?.user.id ?? null;
      if (shouldReloadForUserChange(previousId, currentId)) {
        window.location.reload();
      }
      previousId = currentId;
    });

    return () => subscription.unsubscribe();
  }, []);

  return null;
}
