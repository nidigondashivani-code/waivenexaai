import { STATS } from "../constants";

export function StatsCards() {
  return (
    <dl className="grid grid-cols-3 gap-2 xl:gap-2.5">
      {STATS.map(({ value, label }) => (
        <div key={label} className="auth-glass flex flex-col-reverse justify-end rounded-xl p-3 lg:px-4">
          <dt className="text-2xs font-medium text-ink-600 lg:text-xs">{label}</dt>
          <dd className="auth-gradient-text w-fit text-xl font-extrabold tracking-tight lg:text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
