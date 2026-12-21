export const CUSTOMER_ADDRESS_KINDS = ["home", "work", "shop", "school"] as const;

export type CustomerAddressKind = (typeof CUSTOMER_ADDRESS_KINDS)[number];

const KIND_ALIASES: Record<string, CustomerAddressKind> = {
  home: "home",
  house: "home",
  بيت: "home",
  منزل: "home",
  المنزل: "home",
  work: "work",
  office: "work",
  عمل: "work",
  العمل: "work",
  shop: "shop",
  store: "shop",
  محل: "shop",
  المحل: "shop",
  school: "school",
  مدرسة: "school",
  المدرسة: "school",
};

export function isCustomerAddressKind(value: string): value is CustomerAddressKind {
  return (CUSTOMER_ADDRESS_KINDS as readonly string[]).includes(value);
}

export function resolveCustomerAddressKind(label: string): CustomerAddressKind | null {
  const key = label.trim().toLowerCase();
  return KIND_ALIASES[key] ?? KIND_ALIASES[label.trim()] ?? null;
}

export function addressKindMessageKey(kind: CustomerAddressKind): string {
  if (kind === "home") {
    return "menu.addressKindHome";
  }
  if (kind === "work") {
    return "menu.addressKindWork";
  }
  if (kind === "shop") {
    return "menu.addressKindShop";
  }
  return "menu.addressKindSchool";
}
