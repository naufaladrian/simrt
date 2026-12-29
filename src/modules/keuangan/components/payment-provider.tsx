"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type SavedPayment = {
  categoryId: string;
  residentId: string;
  month: string;
  closeHref: string;
  marked?: boolean;
};

const PaymentContext = createContext<{
  payment: SavedPayment | null;
  setPayment: (payment: SavedPayment) => void;
} | null>(null);

export function PaymentProvider({ creating, children }: { creating: boolean; children: ReactNode }) {
  const [payment, setPayment] = useState<SavedPayment | null>(null);
  if (!creating && payment) setPayment(null);

  return (
    <PaymentContext.Provider value={{ payment, setPayment }}>
      {children}
    </PaymentContext.Provider>
  );
}

export function usePayment() {
  const context = useContext(PaymentContext);
  if (!context) throw new Error("Pemantauan pembayaran tidak tersedia.");
  return context;
}
