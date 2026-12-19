// Only the service supplies disclosure text. Render as text and link to our own documents.
export function reviewAccess(
  container,
  button,
  notice,
  projectId,
  profile,
  provider,
) {
  if (
    !notice ||
    notice.provider !== provider ||
    notice.projectId !== projectId ||
    !Array.isArray(notice.permissions) ||
    !notice.permissions.length ||
    !notice.version ||
    !notice.terms ||
    !notice.authority ||
    !notice.privacy ||
    (provider === "square" && !notice.payments)
  ) {
    throw Error(
      "Access details are unavailable. Please refresh before connecting.",
    );
  }
  const section = document.createElement("section");
  section.className = "integration-review";
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }
  if (provider !== "square") add(section, "strong", profile);
  add(section, "h3", "What Steady Hands can access");
  const list = add(section, "ul");
  for (const line of notice.permissions) add(list, "li", line);
  add(section, "p", notice.limit);
  const topic = provider === "square" ? "square" : "email";
  const group = topic === "square" ? "Square" : "Email";
  const links = add(section, "div");
  links.className = "review-documents";
  for (const [label, path] of [
    [group + " Terms & Conditions", "terms-and-conditions.html#" + topic],
    [group + " Privacy Policy", "privacy-policy.html#" + topic],
    ["Website & Services Terms", "terms-and-conditions.html#website"],
  ]) {
    const a = add(links, "a", label);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.href = "https://steadyhandsop.com/" + path;
  }
  add(section, "small", "Version " + notice.version + " · Opens in a new tab");
  const checks = new Map();
  for (const field of ["terms", "privacy", "authority", "payments"]) {
    if (!notice[field]) continue;
    const label = add(section, "label");
    const input = add(label, "input");
    input.type = "checkbox";
    input.autocomplete = "off";
    input.checked = false;
    input.required = true;
    input.name = field;
    add(label, "span", notice[field]);
    checks.set(field, input);
  }
  const complete = () => [...checks.values()].every((input) => input.checked);
  let busy = false;
  const update = () => {
    button.disabled = busy || !complete();
    for (const input of checks.values()) input.disabled = busy;
  };
  section.addEventListener("change", update);
  container.insertBefore(section, button);
  update();
  return {
    take() {
      if (busy || !complete()) return null;
      busy = true;
      update();
      return {
        version: notice.version,
        provider,
        projectId,
        ...Object.fromEntries(
          [...checks].map(([key, input]) => [key, input.checked]),
        ),
      };
    },
    retry() {
      busy = false;
      update();
    },
  };
}
