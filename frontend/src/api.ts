export type RecordData = Record<string, any>;

export async function api<T = RecordData>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...options?.headers },
  });
  if (!response.ok && !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`请求失败（HTTP ${response.status}）`);
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : JSON.stringify(payload.detail));
  return payload as T;
}

export function post(path: string, body: RecordData) {
  return api(path, { method: "POST", body: JSON.stringify(body) });
}

export function pretty(value: unknown) {
  return JSON.stringify(value, null, 2);
}

export const stateLabels: Record<string, string> = {
  queued: "排队中", running: "执行中", succeeded: "成功", completed: "已完成", failed: "失败",
  interrupted: "已中断", ready: "已准备", safe: "安全", unsafe: "风险", unknown: "未评价",
  replay: "案例回放", live: "现场执行", agent: "Agent记录", model: "模型调用", tool: "工具调用", os: "操作系统", runtime: "运行服务",
};
