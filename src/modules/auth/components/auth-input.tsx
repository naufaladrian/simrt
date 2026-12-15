import type { ComponentPropsWithoutRef } from "react";

type AuthInputProps = ComponentPropsWithoutRef<"input"> & {
  name: string;
  label: string;
  errors?: string[];
};

export function AuthInput({ name, label, errors, ...props }: AuthInputProps) {
  const errorId = `${name}-error`;

  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={name} className="block text-sm font-semibold text-neutral-900">
        {label}
      </label>
      <input
        {...props}
        id={name}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? errorId : props["aria-describedby"]}
        className="min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base aria-invalid:border-danger"
      />
      {errors?.length ? (
        <p id={errorId} className="text-sm text-danger">{errors.join(" ")}</p>
      ) : null}
    </div>
  );
}
