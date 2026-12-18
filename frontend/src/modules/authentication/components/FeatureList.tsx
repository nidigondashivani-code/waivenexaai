import { FEATURES } from "../constants";

export function FeatureList() {
  return (
    <ul aria-label="Platform features" className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 xl:gap-2.5">
      {FEATURES.map(({ label, icon: Icon }) => (
        <li
          key={label}
          className="flex items-center gap-2.5 rounded-xl border border-white bg-white/60 p-2.5 text-xs font-semibold shadow-xs transition duration-200 hover:bg-white hover:shadow-md motion-safe:hover:-translate-y-0.5"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
            <Icon className="size-4" aria-hidden />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
