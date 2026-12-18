import { Button, type ButtonProps } from "@wavenexa/ui";

/** Full-width gradient button that submits an authentication form. */
export function SubmitButton(props: Omit<ButtonProps, "type" | "size" | "fullWidth" | "className">) {
  return (
    <Button
      type="submit"
      size="md"
      fullWidth
      className="auth-gradient h-11 shadow-md shadow-primary/15 hover:shadow-lg hover:shadow-primary/20 motion-reduce:hover:translate-y-0"
      {...props}
    />
  );
}
