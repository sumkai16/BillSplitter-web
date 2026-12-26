/** The id used in paid_by, splits and payments: a profile id or a guest id. */
export const personKey = (member) => member.user_id || member.guest_id;

const details = (member) => member?.guests || member?.profiles;
export const firstNameOf = (member) => details(member)?.first_name || "Unknown";
export const personName = (member) => {
  const { first_name, last_name } = details(member) || {};
  return [first_name, last_name].filter(Boolean).join(" ") || "Unknown";
};

/** "Ana Marie Cruz" -> { firstName: "Ana Marie", lastName: "Cruz" }. The last name may be "". */
export function splitName(name) {
  const words = name.trim().split(/\s+/);
  const lastName = words.length > 1 ? words.pop() : "";
  return { firstName: words.join(" "), lastName };
}

/** The database writes its own errors (P0001) for users to read. Other errors are technical. */
export const userMessage = (error) =>
  error?.code === "P0001" ? error.message : "Something went wrong. Please try again.";
