import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const html = readFileSync("public/order-details.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1] ?? "").join("\n");

function initialize() {
  document.open();
  document.write(html.replace(/<script>[\s\S]*?<\/script>/g, ""));
  document.close();
  // Execute the actual uploaded scripts, with their original DOM and shared scope.
  return new Function(`${scripts}\ndocument.getElementById('deliveryDivision').onchange = updateDeliveryCities;\ndocument.getElementById('deliveryCity').onchange = updateDeliveryAreas;\n['deliveryArea','deliveryLabelOffice','deliveryLabelHome'].forEach(id => { document.getElementById(id).onchange = previewDeliveryAddress; });\nreturn { restoreSavedOrderState, getNotificationHistory, getStoredDeliveryAddress, saveDeliveryAddress, openNotificationComposer, trackingEvents, readOrderState, setStoredDeliveryAddress, savePaymentStatus, getCurrentPaymentStatus, openOrdersList, openCustomerDetails, openProductDetails, openOrderCancellation, openShipmentModal, createShipment, orderDocumentData, validateFields, queryNotificationHistory, resetNotificationHistoryControls, renderNotificationHistory, sendCustomerNotification, addNote, clearOrderNote, initializeOrderForms, resetOrderForm, openDeliveryAddressModal, saveOrderStatus, openOrderStatusModal, getPaymentReceipts, getReceiptProducts, getReceiptShipment };`)() as {
    restoreSavedOrderState: () => void;
    getNotificationHistory: () => unknown[];
    getStoredDeliveryAddress: () => Record<string, string>;
    saveDeliveryAddress: () => void;
    openNotificationComposer: (context: string, text: string, message: string, type: string, channels: string[]) => void;
    trackingEvents: (shipment: Record<string, unknown>) => string[][];
    readOrderState: () => unknown;
    setStoredDeliveryAddress: (address: Record<string, string>) => void;
    savePaymentStatus: () => void;
    getCurrentPaymentStatus: () => string;
    openOrdersList: (event: { preventDefault: () => void }) => void;
    openCustomerDetails: (event: { preventDefault: () => void }) => void;
    openProductDetails: (event: { preventDefault: () => void; currentTarget: { textContent: string } }) => void;
    openOrderCancellation: () => void;
    openShipmentModal: () => void;
    createShipment: () => void;
    orderDocumentData: { shipments: Array<Record<string, unknown>>; email: string };
    validateFields: (ids: string[]) => boolean;
    queryNotificationHistory: (records: Array<Record<string, string>>, search?: string, channel?: string, status?: string, sort?: string) => Array<Record<string, string>>;
    resetNotificationHistoryControls: () => void;
    renderNotificationHistory: () => void;
    sendCustomerNotification: () => void;
    addNote: () => void;
    clearOrderNote: () => void;
    initializeOrderForms: () => void;
    resetOrderForm: (id: string) => void;
    openDeliveryAddressModal: () => void;
    saveOrderStatus: () => void;
    openOrderStatusModal: () => void;
    getPaymentReceipts: () => Array<{ id: string }>;
    getReceiptProducts: (id: string) => Array<{ name: string; qty: number; price: number }>;
    getReceiptShipment: (id: string) => Record<string, unknown> | null;
  };
}

describe("Uploaded order JavaScript regressions", () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it("restores the recorded payment amount rather than zeroing it", () => {
    const app = initialize();
    localStorage.setItem("sholok_order_state_#SHL-20260820-00453_payment", JSON.stringify({ status: "Partially Paid", amount: 100 }));
    app.restoreSavedOrderState();
    expect(document.getElementById("paymentStatusBadge")?.textContent).toBe("Partially Paid");
    expect(document.getElementById("paidAmount")?.textContent).toBe("৳100");
  });

  it("ignores malformed history and shipment data without throwing", () => {
    const app = initialize();
    localStorage.setItem("sholok_notification_history", '{"wrong":true}');
    localStorage.setItem("sholok_order_state_#SHL-20260820-00453", '{"shipments":[null]}');
    expect(app.getNotificationHistory()).toEqual([]);
    expect(() => app.restoreSavedOrderState()).not.toThrow();
  });

  it("carries the chosen notification channels into the composer", () => {
    const app = initialize();
    app.openNotificationComposer("order", "updated", "test", "Order Update", ["SMS"]);
    expect(document.querySelector<HTMLInputElement>("#manualEmail")?.checked).toBe(false);
    expect(document.querySelector<HTMLInputElement>("#manualSms")?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>("#manualPush")?.checked).toBe(false);
  });

  it("keeps an address change available when browser storage is blocked", () => {
    const app = initialize();
    const address = { ...app.getStoredDeliveryAddress(), recipient: "Changed recipient" };
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    try {
      expect(() => app.setStoredDeliveryAddress(address)).not.toThrow();
      expect(app.getStoredDeliveryAddress()["recipient"]).toBe("Changed recipient");
    } finally { blocked.mockRestore(); }
  });

  it("includes recorded shipment status events in tracking", () => {
    const app = initialize();
    const events = app.trackingEvents({ status: "Cancelled", events: [{ status: "Cancelled", at: "2026-11-26T06:52:00Z", actor: "Admin" }] });
    expect(events.at(-1)?.[0]).toBe("Cancelled");
  });

  it("saves the payment note and uses the recorded status in customer documents", () => {
    const app = initialize();
    const select = document.querySelector<HTMLSelectElement>("#paymentStatusSelect");
    const amount = document.querySelector<HTMLInputElement>("#paymentAmount");
    const note = document.querySelector<HTMLTextAreaElement>("#paymentNote");
    if (!select || !amount || !note) throw new Error("Payment fields missing");
    select.value = "Partially Paid";
    amount.value = "100";
    note.value = "Collection recorded";
    app.savePaymentStatus();
    const payment: unknown = JSON.parse(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment") ?? "null");
    expect(payment).toMatchObject({ status: "Partially Paid", amount: 100, note: "Collection recorded" });
    expect(app.getCurrentPaymentStatus()).toBe("Partially Paid");
  });

  it("opens the cancellation workflow with Cancelled selected", () => {
    const app = initialize();
    app.openOrderCancellation();
    expect(document.getElementById("orderStatusModal")?.classList.contains("active")).toBe(true);
    expect(document.querySelector<HTMLSelectElement>("#orderStatusSelect")?.value).toBe("Cancelled");
    expect(document.querySelector<HTMLTextAreaElement>("#orderNotificationMessage")?.value).toContain("has been cancelled");
  });

  it("opens a local orders list instead of using browser history", () => {
    const app = initialize();
    const preventDefault = vi.fn();
    app.openOrdersList({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(document.getElementById("orderDocTitle")?.textContent).toBe("Orders");
    expect(document.getElementById("orderDocBody")?.textContent).toContain("SHL-20260820-00453");
    expect(document.getElementById("orderDocumentModal")?.classList.contains("show")).toBe(true);
  });

  it("opens local customer details without a missing customer page", () => {
    const app = initialize();
    const preventDefault = vi.fn();
    app.openCustomerDetails({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(document.getElementById("orderDocTitle")?.textContent).toBe("Customer — Hasina Begum");
    expect(document.getElementById("orderDocBody")?.textContent).toContain("CUS-000245");
  });

  it("opens the selected product's local details", () => {
    const app = initialize();
    const preventDefault = vi.fn();
    app.openProductDetails({ preventDefault, currentTarget: { textContent: "Wireless Earbuds" } });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(document.getElementById("orderDocTitle")?.textContent).toBe("Product Details");
    expect(document.getElementById("orderDocBody")?.textContent).toContain("EAR-200-106");
    expect(document.getElementById("orderDocBody")?.textContent).toContain("Tech World");
  });

  it("disables products that are already assigned to shipments", () => {
    const app = initialize();
    app.openShipmentModal();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.selector-product input[type="checkbox"]'));
    expect(inputs).toHaveLength(8);
    expect(inputs.every(input => input.disabled && !input.checked)).toBe(true);
  });

  it("uses the shipment form values when creating a shipment", () => {
    const app = initialize();
    app.orderDocumentData.shipments.length = 0;
    const values: Record<string, string> = {
      shipmentSource: "Tech World",
      shipmentType: "Vendor Fulfillment",
      shipmentWeight: "1.5",
      shipmentPackages: "3",
      shipmentDeliveryDate: "2026-12-01",
      shipmentCourier: "RedX",
      shipmentTrackingNumber: "TRACK-123",
      shipmentDeliveryInstructions: "Call before delivery"
    };
    for (const [id, value] of Object.entries(values)) {
      const field = document.getElementById(id);
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) throw new Error(`Missing field ${id}`);
      field.value = value;
    }
    const selected = document.querySelector<HTMLInputElement>('.selector-product input[value="Wireless Earbuds"]');
    if (!selected) throw new Error("Wireless Earbuds selector missing");
    selected.checked = true;
    app.createShipment();
    expect(app.orderDocumentData.shipments).toHaveLength(1);
    expect(app.orderDocumentData.shipments[0]).toMatchObject({
      source: "Tech World",
      type: "Vendor Fulfillment",
      weight: "1.5 KG",
      packages: "3 Packages",
      eta: "2026-12-01",
      courier: "RedX",
      tracking: "TRACK-123",
      deliveryInstructions: "Call before delivery"
    });
  });

  function setField(id: string, value: string) {
    const field = document.getElementById(id);
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) throw new Error(`Missing field ${id}`);
    field.value = value;
  }

  it("rejects empty required recipient input without saving an address", () => {
    const app = initialize(); app.openDeliveryAddressModal();
    setField("deliveryRecipientName", "  ");
    app.saveDeliveryAddress();
    expect(localStorage.getItem("sholok_delivery_address")).toBeNull();
    expect(app.validateFields(["deliveryRecipientName"])).toBe(false);
  });

  it.each(["abc", "01712", "+880 1YYYYYYYYY", "01212345678"])("rejects invalid edited mobile %s", mobile => {
    const app = initialize(); setField("deliveryRecipientMobile", mobile);
    expect(app.validateFields(["deliveryRecipientMobile"])).toBe(false);
  });

  it.each(["01712345678", "+8801712345678", "+880 1712-345678"])("accepts valid mobile %s", mobile => {
    const app = initialize(); setField("deliveryRecipientMobile", mobile);
    expect(app.validateFields(["deliveryRecipientMobile"])).toBe(true);
  });

  it("preserves the unchanged masked demo contact", () => {
    const app = initialize(); app.openDeliveryAddressModal();
    expect(app.validateFields(["deliveryRecipientMobile"])).toBe(true);
  });

  it("rejects fractional package counts", () => {
    const app = initialize(); setField("shipmentPackages", "1.5");
    expect(app.validateFields(["shipmentPackages"])).toBe(false);
  });

  it("rejects missing package counts instead of silently substituting one", () => {
    const app = initialize(); setField("shipmentPackages", "");
    expect(app.validateFields(["shipmentPackages"])).toBe(false);
  });

  it("rejects negative weight", () => {
    const app = initialize(); setField("shipmentWeight", "-1");
    expect(app.validateFields(["shipmentWeight"])).toBe(false);
  });

  it("accepts payment amounts with two decimals and rejects finer precision", () => {
    const app = initialize(); setField("paymentAmount", "100.25");
    expect(app.validateFields(["paymentAmount"])).toBe(true);
    setField("paymentAmount", "100.251");
    expect(app.validateFields(["paymentAmount"])).toBe(false);
  });

  it("allows a partial payment amount to be updated without a status change", () => {
    const app = initialize(); setField("paymentStatusSelect", "Partially Paid"); setField("paymentAmount", "100");
    app.savePaymentStatus(); setField("paymentAmount", "200"); app.savePaymentStatus();
    expect(JSON.parse(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment") ?? "null")).toMatchObject({ status: "Partially Paid", amount: 200 });
  });

  it("rejects notification messages longer than 1000 characters", () => {
    const app = initialize(); setField("manualNotificationMessage", "a".repeat(1001));
    app.sendCustomerNotification();
    expect(app.getNotificationHistory()).toEqual([]);
  });

  it("rejects blank notification messages before recording anything", () => {
    const app = initialize(); setField("manualNotificationMessage", " "); app.sendCustomerNotification();
    expect(app.getNotificationHistory()).toEqual([]);
  });

  it("requires a channel before recording a notification", () => {
    const app = initialize(); app.openNotificationComposer("order", "updated", "test", "Order Update", []);
    app.sendCustomerNotification(); expect(app.getNotificationHistory()).toEqual([]);
  });

  it("records a frontend demo instead of claiming external delivery", () => {
    const app = initialize(); app.openNotificationComposer("order", "updated", "Browser message", "Order Update", ["Email"]);
    setField("manualNotificationPriority", "Urgent");
    app.sendCustomerNotification();
    expect(app.getNotificationHistory()).toMatchObject([{ status: "Demo Recorded", channel: "Email", message: "Browser message", priority: "Urgent" }]);
  });

  it("rejects an invalid customer email before recording an email notification", () => {
    const app = initialize(); app.orderDocumentData.email = "not-an-email";
    app.openNotificationComposer("order", "updated", "Browser message", "Order Update", ["Email"]);
    app.sendCustomerNotification(); expect(app.getNotificationHistory()).toEqual([]);
  });

  it("rejects payment amounts larger than the order total", () => {
    const app = initialize(); setField("paymentStatusSelect", "Partially Paid"); setField("paymentAmount", "1000000");
    app.savePaymentStatus(); expect(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment")).toBeNull();
  });

  it("rejects a nonzero amount for a failed payment", () => {
    const app = initialize(); setField("paymentStatusSelect", "Failed"); setField("paymentAmount", "100");
    app.savePaymentStatus(); expect(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment")).toBeNull();
  });

  it("ignores stored shipment IDs that could alter document button actions", () => {
    const app = initialize(); const originalId = app.orderDocumentData.shipments[0]?.["id"];
    const shipments = app.orderDocumentData.shipments.map(shipment => ({ ...shipment, id: "invalid'identifier" }));
    localStorage.setItem("sholok_order_state_#SHL-20260820-00453", JSON.stringify({ shipments }));
    app.restoreSavedOrderState(); expect(app.orderDocumentData.shipments[0]?.["id"]).toBe(originalId);
  });

  it("resets product selections even when selector inputs have no IDs", () => {
    const app = initialize(); app.orderDocumentData.shipments.length = 0; app.openShipmentModal();
    const field = document.querySelector<HTMLInputElement>('.selector-product input[value="Wireless Earbuds"]');
    if (!field) throw new Error("Product selector missing");
    document.querySelectorAll<HTMLInputElement>('.selector-product input').forEach(input => { input.onchange = null; });
    field.checked = true; app.resetOrderForm("shipmentModal");
    expect(field.checked).toBe(false); expect(field.disabled).toBe(false);
  });

  it("requires the order message when customer notification is selected", () => {
    const app = initialize(); app.openOrderStatusModal(); setField("orderStatusSelect", "Processing"); setField("orderNotificationMessage", "");
    app.saveOrderStatus(); expect(app.readOrderState()).toBeNull();
  });

  it("rejects markup in a tracking number", () => {
    const app = initialize(); setField("shipmentTrackingNumber", '<img src=x onerror=alert(1)>');
    expect(app.validateFields(["shipmentTrackingNumber"])).toBe(false);
  });

  it("keeps an oversized note out of persistent data", () => {
    const app = initialize(); setField("noteInput", "a".repeat(1001)); app.addNote();
    expect(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_notes")).toBeNull();
  });

  it("clears a draft note without deleting saved notes", () => {
    const app = initialize(); setField("noteInput", "Saved note"); app.addNote();
    const saved = localStorage.getItem("sholok_order_state_#SHL-20260820-00453_notes");
    setField("noteInput", "Draft"); app.clearOrderNote();
    expect((document.getElementById("noteInput") as HTMLTextAreaElement).value).toBe("");
    expect(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_notes")).toBe(saved);
  });

  const records = [
    { id: "a", notificationType: "Order Update", channel: "SMS", message: "Alpha", status: "Sent", admin: "Admin", dateTime: "2026-11-28T10:00:00Z" },
    { id: "b", notificationType: "Address Update", channel: "Email", message: "Beta", status: "Failed", admin: "Admin", dateTime: "2026-11-29T10:00:00Z" },
    { id: "c", notificationType: "Shipment Update", channel: "SMS", message: "Gamma", status: "Sent", admin: "Admin", dateTime: "2026-11-27T10:00:00Z" },
  ];

  it("searches case-insensitively across local messages", () => {
    expect(initialize().queryNotificationHistory(records, "  ALPHA ").map(item => item["id"])).toEqual(["a"]);
  });

  it("searches notification dates", () => {
    expect(initialize().queryNotificationHistory(records, "2026-11-29").map(item => item["id"])).toEqual(["b"]);
  });

  it("combines exact channel and status filters", () => {
    expect(initialize().queryNotificationHistory(records, "", "SMS", "Sent").map(item => item["id"])).toEqual(["a", "c"]);
  });

  it("sorts by actual timestamps without changing stored order", () => {
    const app = initialize(); const original = records.map(item => item.id);
    expect(app.queryNotificationHistory(records, "", "", "", "oldest").map(item => item["id"])).toEqual(["c", "a", "b"]);
    expect(app.queryNotificationHistory(records).map(item => item["id"])).toEqual(["b", "a", "c"]);
    expect(records.map(item => item.id)).toEqual(original);
  });

  it("sorts notification types alphabetically", () => {
    expect(initialize().queryNotificationHistory(records, "", "", "", "type").map(item => item["id"])).toEqual(["b", "a", "c"]);
  });

  it("sorts channels alphabetically", () => {
    expect(initialize().queryNotificationHistory(records, "", "", "", "channel").map(item => item["id"])).toEqual(["b", "a", "c"]);
  });

  it("returns no results for an unmatched filter", () => {
    expect(initialize().queryNotificationHistory(records, "not present", "SMS")).toEqual([]);
  });

  it("resets search, filters and sorting without removing history", () => {
    const app = initialize(); localStorage.setItem("sholok_notification_history", JSON.stringify(records));
    setField("notificationHistorySearch", "Alpha"); setField("notificationHistoryChannel", "SMS"); setField("notificationHistoryStatus", "Failed"); setField("notificationHistorySort", "oldest");
    app.resetNotificationHistoryControls();
    expect(app.getNotificationHistory()).toEqual(records);
    expect((document.getElementById("notificationHistorySearch") as HTMLInputElement).value).toBe("");
    expect((document.getElementById("notificationHistoryChannel") as HTMLSelectElement).value).toBe("");
    expect((document.getElementById("notificationHistoryStatus") as HTMLSelectElement).value).toBe("");
    expect((document.getElementById("notificationHistorySort") as HTMLSelectElement).value).toBe("newest");
  });

  it("restores the address form opening values without persisting a draft", () => {
    const app = initialize(); app.openDeliveryAddressModal();
    setField("deliveryRecipientName", "Draft name"); setField("deliveryDivision", "Sylhet");
    app.resetOrderForm("deliveryAddressModal");
    expect((document.getElementById("deliveryRecipientName") as HTMLInputElement).value).toBe("Hasina Begum");
    expect((document.getElementById("deliveryDivision") as HTMLSelectElement).value).toBe("Dhaka");
    expect((document.getElementById("deliveryCity") as HTMLSelectElement).value).toBe("Dhaka");
    expect((document.getElementById("deliveryArea") as HTMLSelectElement).value).toBe("Khilgaon");
    expect(localStorage.getItem("sholok_delivery_address")).toBeNull();
  });

  it("keeps the original customer and fulfillment receipt identifiers available", () => {
    const app = initialize();
    expect(app.getPaymentReceipts().map(receipt => receipt.id)).toEqual(["customer", "sholok", "abc", "tech"]);
    expect(app.getReceiptShipment("tech")?.["id"]).toBe("SHP-20260820-00453-3");
    expect(app.getReceiptProducts("tech")).toEqual([{ name: "Wireless Earbuds", sku: "EAR-200-106", variant: "Black", qty: 1, price: 650 }]);
  });

  it("includes added shipments in receipts without mixing their product data", () => {
    const app = initialize();
    const original = app.orderDocumentData.shipments[2];
    if (!original) throw new Error("Tech shipment missing");
    app.orderDocumentData.shipments.push({ ...original, id: "SHP-20260820-00453-4" });
    expect(app.getPaymentReceipts().map(receipt => receipt.id)).toEqual(["customer", "sholok", "abc", "tech", "SHP-20260820-00453-4"]);
    expect(app.getReceiptProducts("SHP-20260820-00453-4").map(product => product.name)).toEqual(["Wireless Earbuds"]);
    expect(app.getReceiptProducts("customer")).toHaveLength(8);
    expect(app.getReceiptShipment("unknown")).toBeNull();
  });

  it("preserves saved shipment product data across repeated restoration", () => {
    const app = initialize();
    const shipments = app.orderDocumentData.shipments;
    localStorage.setItem("sholok_order_state_#SHL-20260820-00453", JSON.stringify({ orderStatus: "Processing", shipments }));
    app.restoreSavedOrderState();
    app.restoreSavedOrderState();
    expect(app.orderDocumentData.shipments).toEqual(shipments);
    expect(app.getReceiptProducts("customer").reduce((sum, product) => sum + product.qty * product.price, 0)).toBe(9520);
  });

  it("rejects paid status before the order or all shipments are delivered", () => {
    const app = initialize();
    setField("paymentStatusSelect", "Paid");
    setField("paymentAmount", "9770");
    app.savePaymentStatus();
    expect(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment")).toBeNull();
    expect(app.getCurrentPaymentStatus()).toBe("Pending");
  });

  it("records the full order total after delivery is completed", () => {
    const app = initialize();
    app.openOrderStatusModal();
    setField("orderStatusSelect", "Processing");
    app.saveOrderStatus();
    setField("orderStatusSelect", "Delivered");
    app.saveOrderStatus();
    setField("paymentStatusSelect", "Paid");
    setField("paymentAmount", "9770");
    app.savePaymentStatus();
    expect(JSON.parse(localStorage.getItem("sholok_order_state_#SHL-20260820-00453_payment") ?? "null")).toMatchObject({ status: "Paid", amount: 9770 });
  });
});