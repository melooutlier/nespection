import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { imageOptimizationAction } from "@/lib/image-optimization.functions";

type RestoreJob = { id: string; status: string } | null;

export function RestoreProductImagesButton() {
  const rpc = useServerFn(imageOptimizationAction);
  const [job, setJob] = useState<RestoreJob>(null);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase
      .from("image_optimization_jobs")
      .select("id,status")
      .eq("mode", "all")
      .neq("status", "restored")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast.error("Não foi possível verificar as cópias originais.");
          setJob(null);
        } else {
          setJob(data ? { id: data.id, status: data.status } : null);
        }
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  if (loading || !job || job.status === "running") return null;

  const restore = async () => {
    if (!window.confirm(
      "Restaurar as fotografias originais de todos os produtos processados? As imagens alteradas manualmente depois da otimização serão preservadas."
    )) return;
    setRestoring(true);
    try {
      await rpc({ data: { action: "restore", job: job.id } });
      toast.success("Fotografias originais restauradas. A actualizar o catálogo…");
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível restaurar as fotografias.");
      setRestoring(false);
    }
  };

  return (
    <Button type="button" variant="outline" size="sm" disabled={restoring} onClick={() => void restore()}>
      {restoring ? "A restaurar fotografias…" : "Restaurar qualidade original"}
    </Button>
  );
}
