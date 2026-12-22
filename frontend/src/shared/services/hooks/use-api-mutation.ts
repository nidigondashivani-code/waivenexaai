import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";

export interface ApiMutationOptions<TVars, TData> {
  mutationFn: (vars: TVars) => Promise<TData>;
  /** Query keys (prefixes) to invalidate on success. */
  invalidate?: QueryKey[];
  /** Toast on success (string or builder). Omit for silent success. */
  success?: string | ((data: TData, vars: TVars) => string);
  onSuccess?: (data: TData, vars: TVars) => void;
  /** Return true to suppress the default error toast (e.g. to show field errors instead). */
  onError?: (error: ApiError, vars: TVars) => boolean | void;
}

/** useMutation with the platform conventions: invalidate on success, toast success / API errors. */
export function useApiMutation<TVars = void, TData = unknown>(opts: ApiMutationOptions<TVars, TData>) {
  const qc = useQueryClient();
  return useMutation<TData, ApiError, TVars>({
    mutationFn: opts.mutationFn,
    onSuccess: async (data, vars) => {
      await Promise.all((opts.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(data, vars) : opts.success);
      opts.onSuccess?.(data, vars);
    },
    onError: (error, vars) => {
      const err = error instanceof ApiError ? error : new ApiError(0, null);
      if (opts.onError?.(err, vars)) return;
      // A 402 is also explained by the dashboard shell under the same toast id, so it shows once.
      if (err.status === 402 && err.code) return void toast.error(err.message, { id: err.code });
      toast.error(err.message, err.messages.length > 1 ? { description: err.messages.slice(1).join(" · ") } : undefined);
    },
  });
}
