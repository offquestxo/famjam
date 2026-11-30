// One-line toasts for errors and confirmations.
import { useCallback, useState } from 'react';

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null);
  const show = useCallback((text: string) => {
    const id = Date.now();
    setMsg({ text, id });
    setTimeout(() => setMsg(m => (m && m.id === id ? null : m)), 2800);
  }, []);
  const node = msg ? <div className="fj-toast" role="status">{msg.text}</div> : null;
  return [node, show] as const;
}
