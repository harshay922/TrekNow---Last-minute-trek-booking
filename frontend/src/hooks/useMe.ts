import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, errorMessage } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type { MeResponse, MetaResponse } from "@/lib/types";

export function useMeta() {
  return useQuery({ queryKey: ["meta"], queryFn: () => apiGet<MetaResponse>("/meta"), staleTime: 5 * 60_000 });
}

export function useMe() {
  const { isSignedIn, isLoaded } = useAuth();
  const q = useQuery({
    queryKey: ["me", isSignedIn],
    queryFn: () => apiGet<MeResponse>("/me"),
    enabled: isLoaded && !!isSignedIn,
    retry: 1,
  });
  return { ...q, isSignedIn: !!isSignedIn, isLoaded };
}

export function useSaveTrek() {
  const { data: me, isSignedIn } = useMe();
  const navigate = useNavigate();
  const m = useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) =>
      saved ? apiDelete(`/me/saved-treks/${id}`) : apiPost(`/me/saved-treks/${id}`),
    onSuccess: (_d, v) => {
      toast.success(v.saved ? "Removed from saved treks" : "Trek saved");
      queryClient.invalidateQueries({ queryKey: ["me"] });
      queryClient.invalidateQueries({ queryKey: ["saved-treks"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Could not update saved treks")),
  });
  const isSaved = (id: string) => !!me?.saved_trek_ids.includes(id);
  const toggle = (id: string) => {
    if (!isSignedIn) {
      toast.info("Sign in to save treks — browsing and contacts stay open to everyone.");
      navigate("/sign-in");
      return;
    }
    m.mutate({ id, saved: isSaved(id) });
  };
  return { isSaved, toggle, pending: m.isPending };
}
