import * as z from "zod";

export interface RegisterMessages {
  nameMin: string;
  emailInvalid: string;
  passwordMin: string;
  mustUppercase: string;
  mustLowercase: string;
  mustNumber: string;
  mustSpecial: string;
  termsRequired: string;
  mismatch: string;
}

/** Mensagens vêm do chamador (namespace `Auth`), para o erro aparecer no idioma da tela. */
export const buildRegisterSchema = (m: RegisterMessages) =>
  z
    .object({
      name: z.string().min(2, m.nameMin),
      email: z.email(m.emailInvalid),
      password: z
        .string()
        .min(10, m.passwordMin)
        .regex(/[A-Z]/, m.mustUppercase)
        .regex(/[a-z]/, m.mustLowercase)
        .regex(/\d/, m.mustNumber)
        .regex(/[!@#$%^&*]/, m.mustSpecial),
      confirmPassword: z.string(),
      terms: z.boolean().refine((val) => val === true, {
        message: m.termsRequired,
      }),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: m.mismatch,
      path: ["confirmPassword"],
    });

export type RegisterFormData = z.infer<ReturnType<typeof buildRegisterSchema>>;
