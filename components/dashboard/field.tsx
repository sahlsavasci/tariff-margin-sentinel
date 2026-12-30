import type { ReactNode } from "react";

export const NOT_CONNECTED = "Isian valid, tetapi belum disimpan. API persetujuan belum tersambung.";

export const FIELD =
  "block h-11 w-full rounded-md border border-[#64748B] bg-white px-2 text-base outline-none focus-visible:border-[#2B4C7E] focus-visible:ring-3 focus-visible:ring-[#2B4C7E]/30 aria-invalid:border-[#B91C1C] sm:text-sm";

type ControlProps = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined };

/** Label, kontrol, dan pesan error yang saling tertaut untuk pembaca layar. */
export function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const errorId = `${id}-galat`;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children({ id, "aria-invalid": error !== undefined, "aria-describedby": error ? errorId : undefined })}
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-[#B91C1C]">
          {error}
        </p>
      )}
    </div>
  );
}
