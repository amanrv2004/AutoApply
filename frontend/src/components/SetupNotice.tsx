import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

export function SetupNotice({
  title,
  message,
  envVars,
  actionTo,
  actionLabel,
}: {
  title: string;
  message: string;
  envVars?: string[];
  actionTo?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1.5">
          <p className="font-medium">{title}</p>
          <p className="text-xs leading-relaxed opacity-90">{message}</p>
          {envVars && envVars.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {envVars.map((v) => (
                <code
                  key={v}
                  className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-amber-900/50 dark:text-amber-100"
                >
                  {v}
                </code>
              ))}
            </div>
          )}
          {actionTo && actionLabel && (
            <div className="pt-1">
              <Link
                to={actionTo}
                className="text-xs font-medium text-indigo-700 underline underline-offset-4 hover:text-indigo-800 dark:text-indigo-300"
              >
                {actionLabel}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
