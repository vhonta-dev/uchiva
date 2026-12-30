import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  HttpException,
  ValidationPipe,
} from "@nestjs/common";

import { BaseExceptionFilter } from "@nestjs/core";

export type ErrorParams = Record<string, string | number>;

export type ApiErrorOptions = {
  messageKey?: string;
  params?: ErrorParams;
};

@Catch(BadRequestException)
export class ApiBadRequestFilter extends BaseExceptionFilter<BadRequestException> {
  override catch(exception: BadRequestException, host: ArgumentsHost) {
    const body = exception.getResponse();
    super.catch(
      typeof body === "object" && "code" in body
        ? exception
        : apiError(400, "INVALID_INPUT", "Provide a valid JSON request body.", {
            messageKey: "input.invalid_body",
          }),
      host,
    );
  }
}

export function apiError(
  status: number,
  code: string,
  message: string,
  options?: ApiErrorOptions,
) {
  return new HttpException(
    {
      code,
      message,
      ...(options?.messageKey ? { messageKey: options.messageKey } : {}),
      ...(options?.params ? { params: options.params } : {}),
    },
    status,
  );
}

function inferValidationMeta(
  errors: readonly {
    property?: string;
    constraints?: Record<string, string>;
  }[],
): ApiErrorOptions {
  const first = errors[0];
  const constraints = first?.constraints ?? {};
  const messages = Object.values(constraints);
  if (messages.includes("Enter a competition name.")) {
    return { messageKey: "input.competition_name_required" };
  }
  if (messages.includes("Enter a guest display name.")) {
    return { messageKey: "input.guest_name_required" };
  }
  if (
    messages.includes("Enter a guest display name of up to 160 characters.")
  ) {
    return {
      messageKey: "input.guest_name_max_length",
      params: { maxLength: 160 },
    };
  }
  if (
    messages.includes("Enter a display name of up to 160 characters.") ||
    messages.includes("Display name must be text.")
  ) {
    return {
      messageKey: "input.display_name_max_length",
      params: { maxLength: 160 },
    };
  }
  return { messageKey: "input.invalid_body" };
}

export const apiValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  exceptionFactory: (errors) => {
    const meta = inferValidationMeta(errors);
    return new BadRequestException({
      code: "INVALID_INPUT",
      message:
        errors
          .flatMap((error) => Object.values(error.constraints ?? {}))
          .join(". ") || "Provide a valid JSON request body.",
      ...(meta.messageKey ? { messageKey: meta.messageKey } : {}),
      ...(meta.params ? { params: meta.params } : {}),
    });
  },
});
