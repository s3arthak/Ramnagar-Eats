import type { OrderEmailDetails } from "../services/email.js";

/** Build the delivered email payload from an Order document. */
export function deliveredEmailDetails(order: any, customerName?: string): OrderEmailDetails {
  return {
    orderNumber: order.orderNumber,
    orderId: order._id?.toString?.() ?? order.id,
    restaurantName: order.restaurantName,
    customerName,
    items: (order.items ?? []).map((item: any) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      customizations: item.customizations ?? [],
    })),
    address: order.deliveryAddress
      ? {
          label: order.deliveryAddress.label,
          formattedAddress: order.deliveryAddress.formattedAddress,
          pincode: order.deliveryAddress.pincode,
        }
      : undefined,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    discount: order.discount,
    total: order.total,
    couponCode: order.couponCode ?? undefined,
    paymentMethod: order.paymentMethod,
    note: order.note || undefined,
    deliveredAt: new Date().toISOString(),
  };
}
