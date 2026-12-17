import { useId, useState } from "react";
import type { InputHTMLAttributes } from "react";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

function PasswordField({ id, ...props }: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="password-field">
      <input
        {...props}
        aria-label={props["aria-label"] || props.placeholder || "Password"}
        id={inputId}
        type={isVisible ? "text" : "password"}
      />
      <label className="password-visibility-toggle">
        <input
          aria-controls={inputId}
          checked={isVisible}
          onChange={(event) => setIsVisible(event.target.checked)}
          type="checkbox"
        />
        Show {props.placeholder === "Confirm password" ? "confirmation password" : "password"}
      </label>
    </div>
  );
}

export default PasswordField;
