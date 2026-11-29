import type { Bill, BillItem, Business, BusinessSettings, Product } from '../types';
import { formatDateTime } from './format';
import {
  type AppLang,
  resolveCompanyName,
  resolveCustomerName,
  resolveFooterMessage,
  resolveOwnerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateVariant,
} from './i18n';

export function buildEscPosPayload(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings?: BusinessSettings | null,
  lang: AppLang = settings?.catalogLanguage || 'en',
  products: Product[] = [],
): Uint8Array {
  const lineWidth = settings?.paperWidth === '58mm' ? 32 : 48;
  const divider = '-'.repeat(lineWidth);
  const encoder = new TextEncoder();

  const bizName = resolveCompanyName(business?.name, lang);
  const ownerName = resolveOwnerName(business?.proprietor, lang);

  const lines: string[] = [
    '\x1B\x40', // ESC @ Initialize
    '\x1B\x61\x01', // Center align
    '\x1B\x45\x01', // Bold on
    lang === 'en' ? bizName.toUpperCase() : bizName,
    '\x1B\x45\x00', // Bold off
  ];

  if (ownerName) lines.push(`${tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} ${ownerName}`);
  if (business?.phone) lines.push(`${tr(lang, 'Ph:', 'ఫోన్:')} ${business.phone}`);
  if (business?.gstin) lines.push(`${tr(lang, 'GSTIN:', 'జీఎస్‌టీఐఎన్:')} ${business.gstin}`);
  lines.push(divider);
  lines.push('\x1B\x61\x00'); // Left align
  lines.push(`${tr(lang, 'Bill:', 'బిల్ నం:')} ${bill.billNumber}`);
  lines.push(`${tr(lang, 'Date:', 'తేదీ:')} ${formatDateTime(bill.createdAt)}`);
  lines.push(
    `${tr(lang, 'Customer:', 'కస్టమర్:')} ${resolveCustomerName(bill.customerName, lang)}`,
  );
  if (bill.customerMobile) lines.push(`${tr(lang, 'Mobile:', 'మొబైల్:')} ${bill.customerMobile}`);
  lines.push(divider);

  items.forEach((item) => {
    const pName = resolveProductName(
      {
        productId: item.productId,
        productCode: item.productCode,
        productName: item.productName,
      },
      products,
      lang,
    );
    const varTitle = item.variantLabel ? ` (${translateVariant(item.variantLabel, lang)})` : '';
    const title = `${pName}${varTitle}`;
    lines.push(title.slice(0, lineWidth));
    const left = `${item.quantity} x ${item.unitPrice.toFixed(2)}`;
    const right = item.lineTotal.toFixed(2);
    const pad = Math.max(1, lineWidth - left.length - right.length);
    lines.push(`${left}${' '.repeat(pad)}${right}`);
  });

  lines.push(divider);
  const addRow = (k: string, v: string) => {
    const pad = Math.max(1, lineWidth - k.length - v.length);
    lines.push(`${k}${' '.repeat(pad)}${v}`);
  };

  addRow(tr(lang, 'Subtotal', 'సబ్‌టోటల్'), bill.subtotal.toFixed(2));
  if (bill.discountAmount > 0) {
    addRow(tr(lang, 'Discount', 'డిస్కౌంట్'), `-${bill.discountAmount.toFixed(2)}`);
  }
  if (bill.totalTax > 0) addRow(tr(lang, 'GST Tax', 'జీఎస్‌టీ'), bill.totalTax.toFixed(2));
  if ((bill.autoCharge || 0) > 0) {
    addRow(tr(lang, 'Transport', 'రవాణా ఛార్జ్'), (bill.autoCharge || 0).toFixed(2));
  }

  const cur = lang === 'te' ? '₹' : 'Rs.';
  lines.push('\x1B\x45\x01');
  addRow(tr(lang, 'GRAND TOTAL', 'మొత్తం బిల్'), `${cur}${bill.grandTotal.toFixed(2)}`);
  lines.push('\x1B\x45\x00');
  addRow(
    `${tr(lang, 'Paid', 'చెల్లించినది')} (${translatePaymentMethod(bill.paymentMethod, lang)})`,
    `${cur}${bill.amountPaid.toFixed(2)}`,
  );
  if (bill.pendingBalance > 0) {
    addRow(tr(lang, 'Pending Balance', 'బాకీ మొత్తం'), `${cur}${bill.pendingBalance.toFixed(2)}`);
  }

  lines.push(divider);
  lines.push('\x1B\x61\x01');
  lines.push(resolveFooterMessage(settings?.footerMessage, lang));
  lines.push('\n\n\n');
  lines.push('\x1D\x56\x41\x10'); // Cut paper

  return encoder.encode(lines.join('\n'));
}

export async function printViaWebUsb(payload: Uint8Array): Promise<void> {
  const nav = navigator as Navigator & {
    usb?: {
      requestDevice: (opts: { filters: Array<{ classCode?: number }> }) => Promise<{
        open: () => Promise<void>;
        selectConfiguration: (n: number) => Promise<void>;
        claimInterface: (n: number) => Promise<void>;
        transferOut: (endpointNumber: number, data: BufferSource) => Promise<void>;
        configuration?: {
          interfaces: Array<{
            interfaceNumber: number;
            alternate: {
              endpoints: Array<{ direction: string; endpointNumber: number }>;
            };
          }>;
        };
      }>;
    };
  };

  if (!nav.usb) {
    throw new Error('WebUSB is not supported in this browser. Use Chrome/Edge on Desktop or Browser Print.');
  }

  const device = await nav.usb.requestDevice({ filters: [{ classCode: 7 }] });
  await device.open();
  await device.selectConfiguration(1);
  const iface = device.configuration?.interfaces[0];
  const ifaceNum = iface?.interfaceNumber ?? 0;
  await device.claimInterface(ifaceNum);
  const outEndpoint =
    iface?.alternate.endpoints.find((e) => e.direction === 'out')?.endpointNumber ?? 1;
  await device.transferOut(outEndpoint, payload as unknown as BufferSource);
}

export async function printViaBluetooth(payload: Uint8Array): Promise<void> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: string[];
      }) => Promise<{
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              Array<{
                getCharacteristics: () => Promise<
                  Array<{
                    properties: { write: boolean; writeWithoutResponse: boolean };
                    writeValue: (val: BufferSource) => Promise<void>;
                  }>
                >;
              }>
            >;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth is not supported on this device/browser.');
  }

  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    ],
  });

  const server = await device.gatt?.connect();
  if (!server) throw new Error('Unable to connect to Bluetooth printer GATT server.');
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const chars = await service.getCharacteristics();
    const writable = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
    if (writable) {
      const chunkSize = 180;
      for (let i = 0; i < payload.length; i += chunkSize) {
        const chunk = payload.slice(i, i + chunkSize);
        await writable.writeValue(chunk as unknown as BufferSource);
      }
      return;
    }
  }
  throw new Error('No writable ESC/POS characteristic found on selected Bluetooth device.');
}
