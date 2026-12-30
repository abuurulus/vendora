/** An error whose message is written for the person using the site. Anything else is logged and hidden. */
export class UserError extends Error {
  constructor(message: string, readonly fields?: Record<string, string>) {
    super(message)
    this.name = "UserError"
  }
}
