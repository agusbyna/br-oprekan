import type { NotificationType } from "../types";

export function getNotificationClasses(type: NotificationType): string {
  if (type === "success") {
    return "bg-ok-soft border-ok-line text-ok";
  }
  if (type === "error") {
    return "bg-danger-soft border-danger-line text-danger";
  }
  return "bg-info-soft border-info-line text-info";
}
