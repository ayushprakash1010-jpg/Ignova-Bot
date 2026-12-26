import { useQuery } from "@tanstack/react-query";
import apiClient from "../api-client";

/**
 * Loads one API address. What was loaded before shows at once and is loaded
 * again on every visit. The address is also the query's key.
 */
export function useApiGet<T>(url: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: [url],
    queryFn: async () => (await apiClient.get(url)).data as T,
    staleTime: 0,
    enabled,
  });
}
