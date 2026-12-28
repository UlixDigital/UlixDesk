/** User-facing copy for the invite-only customer support portal. */

export const portalCopy = {
  title: "Support Portal",
  myTickets: "My Tickets",
  submitRequest: "Submit a request",
  signIn: "Sign in",
  signOut: "Sign out",
  inviteOnly: "Portal access is invite-only. There is no public sign-up.",
  activateAccount: "Activate account",
  passwordLabel: "Password",
  confirmPasswordLabel: "Confirm password",
  passwordTooShort: "Password must be at least 8 characters.",
  passwordMismatch: "Those passwords don't match.",
  invalidLogin: "That email or password is incorrect.",
  inviteInvalid: "This invite link is invalid or no longer available.",
  emptyTitle: "No tickets yet",
  emptyBody: "Submit a request and the Ulix team will pick it up.",
  commentsHeading: "Comments",
  replyLabel: "Reply",
  sendReply: "Send reply",
  staffBadge: "Staff",
  customerBadge: "Customer",
  reporterLabel: "Reporter",
  backToTickets: "My Tickets",
  loginIntro: "Sign in to view your support tickets.",
  activateIntro: "Choose a password to activate your support portal account.",
} as const;

export const PORTAL_PASSWORD_MIN = 8;
