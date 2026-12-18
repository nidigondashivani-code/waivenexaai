import { Button, type ButtonProps } from "@wavenexa/ui";

/** Full-width gradient button that submits an authentication form. */
export function SubmitButton(props: Omit<ButtonProps, "type" | "size" | "fullWidth" | "className">) {
  return (
    <Button
      type="submit"
      size="lg"
      fullWidth
      className="auth-gradient shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/30 motion-reduce:hover:translate-y-0"
      {...props}
    />
  );
}
