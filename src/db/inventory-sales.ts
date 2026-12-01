import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  customers,
  expenses,
  notificationsFeed,
  onlineOrderItems,
  onlineOrders,
  products,
  productVariants,
  returnsRecords,
  saleItems,
  salesOrders,
  stockMovements,
  supplierPurchases,
  suppliers,
  type Product,
  type ProductVariant,
  type SaleItem,
  type SalesOrder,
} from './schema.ts';
import { getBusinessSettings, recordAuditLog } from './repository.ts';
import type {
  BestSellingProductMetric,
  BusinessAlertItem,
  DepartmentId,
  MonthlySalesPoint,
  ProductCategory,
  RecentDashboardTransaction,
} from '../types.ts';

export interface ProductWithVariants extends Product {
  variants: ProductVariant[];
  totalStock: number;
}

export interface SaleWithItems extends SalesOrder {
  items: SaleItem[];
}

export interface StockMovementDetail {
  id: number;
  variantId: number;
  productId: number;
  productName: string;
  size: string;
  colour: string;
  changeQty: number;
  reason: string;
  reference: string;
  actorUid: string;
  createdAt: Date;
}

export async function listProductsWithVariants(): Promise<ProductWithVariants[]> {
  try {
    const allProducts = await db
      .select()
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(desc(products.createdAt), asc(products.name));

    if (allProducts.length === 0) return [];

    const productIds = allProducts.map((p) => p.id);
    const allVariants = await db
      .select()
      .from(productVariants)
      .where(inArray(productVariants.productId, productIds))
      .orderBy(asc(productVariants.id));

    const variantsByProduct = new Map<number, ProductVariant[]>();
    for (const v of allVariants) {
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    return allProducts.map((p) => {
      const variants = variantsByProduct.get(p.id) || [];
      const totalStock = variants.reduce((sum, v) => sum + v.stockQty, 0);
      return { ...p, variants, totalStock };
    });
  } catch (error) {
    console.error('Failed to list products:', error);
    throw new Error('Failed to load products and stock.', { cause: error });
  }
}

export async function listRecentStockMovements(limit = 30): Promise<StockMovementDetail[]> {
  try {
    const rows = await db
      .select({
        id: stockMovements.id,
        variantId: stockMovements.variantId,
        productId: stockMovements.productId,
        productName: products.name,
        size: productVariants.size,
        colour: productVariants.colour,
        changeQty: stockMovements.changeQty,
        reason: stockMovements.reason,
        reference: stockMovements.reference,
        actorUid: stockMovements.actorUid,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .innerJoin(productVariants, eq(stockMovements.variantId, productVariants.id))
      .orderBy(desc(stockMovements.createdAt))
      .limit(limit);

    return rows;
  } catch (error) {
    console.error('Failed to load stock movements:', error);
    throw new Error('Failed to load stock movements.', { cause: error });
  }
}

export async function createProductWithVariants(
  actorUid: string,
  actorEmail: string,
  input: {
    sku: string;
    name: string;
    category: ProductCategory;
    costPriceZmw: number;
    sellingPriceZmw: number;
    description: string;
    imageUrl?: string;
    variants: Array<{
      size: string;
      colour: string;
      stockQty: number;
      reorderLevel: number;
    }>;
  }
): Promise<ProductWithVariants> {
  try {
    const result = await db.transaction(async (tx) => {
      const [createdProduct] = await tx
        .insert(products)
        .values({
          sku: input.sku,
          name: input.name,
          category: input.category,
          costPriceZmw: input.costPriceZmw,
          sellingPriceZmw: input.sellingPriceZmw,
          description: input.description,
          imageUrl: input.imageUrl || '',
          createdByUid: actorUid,
        })
        .returning();

      const insertedVariants = await tx
        .insert(productVariants)
        .values(
          input.variants.map((v) => ({
            productId: createdProduct.id,
            size: v.size,
            colour: v.colour,
            stockQty: v.stockQty,
            reorderLevel: v.reorderLevel,
          }))
        )
        .returning();

      const movementsToInsert = insertedVariants
        .filter((v) => v.stockQty > 0)
        .map((v) => ({
          variantId: v.id,
          productId: createdProduct.id,
          changeQty: v.stockQty,
          reason: 'initial_stock',
          reference: `SKU ${createdProduct.sku}`,
          actorUid,
        }));

      if (movementsToInsert.length > 0) {
        await tx.insert(stockMovements).values(movementsToInsert);
      }

      const totalStock = insertedVariants.reduce((sum, v) => sum + v.stockQty, 0);
      return {
        ...createdProduct,
        variants: insertedVariants,
        totalStock,
      };
    });

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PRODUCT_CREATED',
      target: result.sku,
      details: `Added ${result.category} product "${result.name}" with ${result.variants.length} size/colour variants (${result.totalStock} units)`,
    });

    return result;
  } catch (error: any) {
    console.error('Failed to create product:', error);
    if (error?.code === '23505') {
      throw new Error('A product with this SKU already exists.', { cause: error });
    }
    throw new Error(error?.message || 'Failed to add product.', { cause: error });
  }
}

export async function addVariantToProduct(
  actorUid: string,
  actorEmail: string,
  productId: number,
  input: { size: string; colour: string; stockQty: number; reorderLevel: number }
): Promise<ProductVariant> {
  try {
    const productRows = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (productRows.length === 0) {
      throw new Error('Product not found.');
    }

    const created = await db.transaction(async (tx) => {
      const [variant] = await tx
        .insert(productVariants)
        .values({
          productId,
          size: input.size,
          colour: input.colour,
          stockQty: input.stockQty,
          reorderLevel: input.reorderLevel,
        })
        .returning();

      if (variant.stockQty > 0) {
        await tx.insert(stockMovements).values({
          variantId: variant.id,
          productId,
          changeQty: variant.stockQty,
          reason: 'initial_stock',
          reference: `Variant ${variant.size} · ${variant.colour}`,
          actorUid,
        });
      }

      return variant;
    });

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PRODUCT_VARIANT_ADDED',
      target: productRows[0].sku,
      details: `Added ${input.size} / ${input.colour} (${input.stockQty} units) to ${productRows[0].name}`,
    });

    return created;
  } catch (error: any) {
    console.error('Failed to add product variant:', error);
    throw new Error(error?.message || 'Failed to add size/colour variant.', { cause: error });
  }
}

export async function deleteProductById(
  actorUid: string,
  actorEmail: string,
  productId: number
): Promise<{ deleted: boolean; archived: boolean; productName: string }> {
  try {
    const existingRows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.isActive, true)))
      .limit(1);

    if (existingRows.length === 0) {
      throw new Error('Product not found or already deleted.');
    }

    const target = existingRows[0];
    const linkedSales = await db
      .select({ id: saleItems.id })
      .from(saleItems)
      .where(eq(saleItems.productId, productId))
      .limit(1);

    let archived = false;
    if (linkedSales.length > 0) {
      // Preserve historical receipt integrity while removing product from catalog
      archived = true;
      await db
        .update(products)
        .set({
          isActive: false,
          sku: `${target.sku}-DEL-${target.id}`.slice(0, 80),
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId));
    } else {
      await db.delete(products).where(eq(products.id, productId));
    }

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PRODUCT_DELETED',
      target: target.sku,
      details: `${archived ? 'Archived' : 'Deleted'} product "${target.name}"`,
    });

    return { deleted: true, archived, productName: target.name };
  } catch (error: any) {
    console.error('Failed to delete product:', error);
    throw new Error(error?.message || 'Failed to delete product.', { cause: error });
  }
}

export async function updateProductImage(
  actorUid: string,
  actorEmail: string,
  productId: number,
  imageUrl: string
): Promise<{ id: number; imageUrl: string; name: string }> {
  try {
    const existingRows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.isActive, true)))
      .limit(1);

    if (existingRows.length === 0) {
      throw new Error('Product not found.');
    }

    const target = existingRows[0];
    const [updated] = await db
      .update(products)
      .set({
        imageUrl,
        updatedAt: new Date(),
      })
      .where(eq(products.id, productId))
      .returning({
        id: products.id,
        imageUrl: products.imageUrl,
        name: products.name,
      });

    const isRemoving = imageUrl === '';
    await recordAuditLog({
      actorUid,
      actorEmail,
      action: isRemoving ? 'PRODUCT_IMAGE_DELETED' : 'PRODUCT_IMAGE_UPDATED',
      target: target.sku,
      details: isRemoving
        ? `Deleted picture from ${target.category} product "${target.name}"`
        : `Updated picture on ${target.category} product "${target.name}"`,
    });

    return updated;
  } catch (error: any) {
    console.error('Failed to update product image:', error);
    throw new Error(error?.message || 'Failed to update product picture.', { cause: error });
  }
}

export async function deleteVariantById(
  actorUid: string,
  actorEmail: string,
  variantId: number
): Promise<{ deleted: boolean; variantId: number }> {
  try {
    const existing = await db
      .select({
        id: productVariants.id,
        productId: productVariants.productId,
        size: productVariants.size,
        colour: productVariants.colour,
        sku: products.sku,
        productName: products.name,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(eq(productVariants.id, variantId))
      .limit(1);

    if (existing.length === 0) {
      throw new Error('Size/colour variant not found.');
    }

    const allForProduct = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.productId, existing[0].productId));

    if (allForProduct.length <= 1) {
      throw new Error('Cannot delete the last remaining size/colour variant. Delete the product instead.');
    }

    const linkedSales = await db
      .select({ id: saleItems.id })
      .from(saleItems)
      .where(eq(saleItems.variantId, variantId))
      .limit(1);

    if (linkedSales.length > 0) {
      throw new Error('Cannot delete a variant with past POS receipts. Adjust stock to 0 instead.');
    }

    await db.delete(productVariants).where(eq(productVariants.id, variantId));

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PRODUCT_VARIANT_DELETED',
      target: existing[0].sku,
      details: `Deleted ${existing[0].size} · ${existing[0].colour} variant from "${existing[0].productName}"`,
    });

    return { deleted: true, variantId };
  } catch (error: any) {
    console.error('Failed to delete variant:', error);
    throw new Error(error?.message || 'Failed to delete variant.', { cause: error });
  }
}

export async function adjustVariantStock(
  actorUid: string,
  actorEmail: string,
  variantId: number,
  deltaQty: number,
  reason: 'restock' | 'adjustment',
  reference: string
): Promise<ProductVariant> {
  try {
    const updated = await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
        .limit(1);

      if (existing.length === 0) {
        throw new Error('Product variant not found.');
      }

      const nextQty = existing[0].stockQty + deltaQty;
      if (nextQty < 0) {
        throw new Error('Stock quantity cannot drop below zero.');
      }

      const [row] = await tx
        .update(productVariants)
        .set({
          stockQty: nextQty,
          updatedAt: new Date(),
        })
        .where(
          deltaQty < 0
            ? and(
                eq(productVariants.id, variantId),
                gte(productVariants.stockQty, Math.abs(deltaQty))
              )
            : eq(productVariants.id, variantId)
        )
        .returning();

      if (!row) {
        throw new Error('Insufficient stock for adjustment.');
      }

      await tx.insert(stockMovements).values({
        variantId: row.id,
        productId: row.productId,
        changeQty: deltaQty,
        reason,
        reference,
        actorUid,
      });

      return row;
    });

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: deltaQty >= 0 ? 'STOCK_RESTOCKED' : 'STOCK_ADJUSTED',
      target: `Variant #${variantId}`,
      details: `Changed stock by ${deltaQty >= 0 ? `+${deltaQty}` : deltaQty} (${updated.size} · ${updated.colour}) -> ${updated.stockQty} remaining`,
    });

    return updated;
  } catch (error: any) {
    console.error('Failed to adjust stock:', error);
    throw new Error(error?.message || 'Failed to update stock quantity.', { cause: error });
  }
}

export async function recordPosSale(
  actorUid: string,
  actorEmail: string,
  input: {
    customerName: string;
    customerPhone: string;
    paymentMethod: 'cash' | 'airtel_money' | 'mtn_momo' | 'card';
    discountZmw: number;
    amountTenderedZmw: number;
    items: Array<{ variantId: number; quantity: number }>;
  }
): Promise<SaleWithItems> {
  try {
    const settings = await getBusinessSettings();
    const taxRatePercent = 0;

    // Combine duplicate variantIds so stock deduction is strictly checked in aggregate
    const mergedMap = new Map<number, number>();
    for (const item of input.items) {
      mergedMap.set(item.variantId, (mergedMap.get(item.variantId) || 0) + item.quantity);
    }
    const consolidatedItems = Array.from(mergedMap.entries()).map(([variantId, quantity]) => ({
      variantId,
      quantity,
    }));

    const saleResult = await db.transaction(async (tx) => {
      const preparedLines: Array<{
        productId: number;
        variantId: number;
        productName: string;
        category: string;
        size: string;
        colour: string;
        quantity: number;
        unitPriceZmw: number;
        lineTotalZmw: number;
      }> = [];

      let subtotalZmw = 0;

      for (const line of consolidatedItems) {
        const joined = await tx
          .select({
            variantId: productVariants.id,
            productId: products.id,
            productName: products.name,
            category: products.category,
            sellingPriceZmw: products.sellingPriceZmw,
            size: productVariants.size,
            colour: productVariants.colour,
            stockQty: productVariants.stockQty,
          })
          .from(productVariants)
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(eq(productVariants.id, line.variantId))
          .limit(1);

        if (joined.length === 0) {
          throw new Error('Selected product variant no longer exists.');
        }

        const itemInfo = joined[0];
        if (itemInfo.stockQty < line.quantity) {
          throw new Error(
            `Insufficient stock for ${itemInfo.productName} (${itemInfo.size} · ${itemInfo.colour}). Only ${itemInfo.stockQty} left.`
          );
        }

        // Atomic conditional stock deduction
        const [deducted] = await tx
          .update(productVariants)
          .set({
            stockQty: sql`${productVariants.stockQty} - ${line.quantity}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(productVariants.id, line.variantId),
              gte(productVariants.stockQty, line.quantity)
            )
          )
          .returning();

        if (!deducted) {
          throw new Error(
            `Insufficient stock for ${itemInfo.productName} (${itemInfo.size} · ${itemInfo.colour}).`
          );
        }

        const lineTotalZmw = Number((itemInfo.sellingPriceZmw * line.quantity).toFixed(2));
        subtotalZmw = Number((subtotalZmw + lineTotalZmw).toFixed(2));

        preparedLines.push({
          productId: itemInfo.productId,
          variantId: itemInfo.variantId,
          productName: itemInfo.productName,
          category: itemInfo.category,
          size: itemInfo.size,
          colour: itemInfo.colour,
          quantity: line.quantity,
          unitPriceZmw: itemInfo.sellingPriceZmw,
          lineTotalZmw,
        });
      }

      if (input.discountZmw < 0 || input.discountZmw > subtotalZmw) {
        throw new Error('Discount cannot be negative or exceed the subtotal.');
      }

      const vatZmw = 0;
      const totalZmw = Number((subtotalZmw - input.discountZmw).toFixed(2));

      const effectiveTendered =
        input.paymentMethod === 'cash'
          ? Number(input.amountTenderedZmw.toFixed(2))
          : totalZmw;

      if (input.paymentMethod === 'cash' && effectiveTendered < totalZmw) {
        throw new Error(
          `Cash tendered (${settings.currencySymbol} ${effectiveTendered.toFixed(2)}) is less than total payable (${settings.currencySymbol} ${totalZmw.toFixed(2)}).`
        );
      }

      const changeZmw = Number(Math.max(0, effectiveTendered - totalZmw).toFixed(2));
      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const randomTag = Math.floor(1000 + Math.random() * 9000);
      const receiptNumber = `IW-${dateTag}-${randomTag}`;

      const [order] = await tx
        .insert(salesOrders)
        .values({
          receiptNumber,
          customerName: input.customerName || 'Walk-in Customer',
          customerPhone: input.customerPhone || '',
          paymentMethod: input.paymentMethod,
          subtotalZmw,
          taxRatePercent,
          vatZmw,
          discountZmw: input.discountZmw,
          totalZmw,
          amountTenderedZmw: effectiveTendered,
          changeZmw,
          cashierUid: actorUid,
          cashierEmail: actorEmail,
        })
        .returning();

      const insertedItems = await tx
        .insert(saleItems)
        .values(
          preparedLines.map((l) => ({
            saleId: order.id,
            ...l,
          }))
        )
        .returning();

      await tx.insert(stockMovements).values(
        preparedLines.map((l) => ({
          variantId: l.variantId,
          productId: l.productId,
          changeQty: -l.quantity,
          reason: 'sale',
          reference: receiptNumber,
          actorUid,
        }))
      );

      return { ...order, items: insertedItems };
    });

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'POS_SALE_RECORDED',
      target: saleResult.receiptNumber,
      details: `Recorded sale ${saleResult.receiptNumber} for ${saleResult.customerName} (${settings.currencySymbol} ${saleResult.totalZmw.toFixed(2)} via ${saleResult.paymentMethod})`,
    });

    return saleResult;
  } catch (error: any) {
    console.error('Failed to record POS sale:', error);
    throw new Error(error?.message || 'Failed to complete sale.', { cause: error });
  }
}

export async function listSalesOrders(limit = 40): Promise<SaleWithItems[]> {
  try {
    const orders = await db
      .select()
      .from(salesOrders)
      .orderBy(desc(salesOrders.createdAt))
      .limit(limit);

    if (orders.length === 0) return [];

    const orderIds = orders.map((o) => o.id);
    const items = await db
      .select()
      .from(saleItems)
      .where(inArray(saleItems.saleId, orderIds))
      .orderBy(asc(saleItems.id));

    const itemsBySale = new Map<number, SaleItem[]>();
    for (const item of items) {
      const list = itemsBySale.get(item.saleId) || [];
      list.push(item);
      itemsBySale.set(item.saleId, list);
    }

    return orders.map((o) => ({
      ...o,
      items: itemsBySale.get(o.id) || [],
    }));
  } catch (error) {
    console.error('Failed to load sales orders:', error);
    throw new Error('Failed to load sales history.', { cause: error });
  }
}

export async function deleteSaleById(
  actorUid: string,
  actorEmail: string,
  saleId: number
): Promise<{ deleted: boolean; receiptNumber: string }> {
  try {
    const settings = await getBusinessSettings();
    const existingOrders = await db
      .select()
      .from(salesOrders)
      .where(eq(salesOrders.id, saleId))
      .limit(1);

    if (existingOrders.length === 0) {
      throw new Error('Receipt not found or already deleted.');
    }

    const order = existingOrders[0];
    const items = await db
      .select()
      .from(saleItems)
      .where(eq(saleItems.saleId, saleId));

    let restoredUnits = 0;

    await db.transaction(async (tx) => {
      for (const item of items) {
        const variantRows = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(eq(productVariants.id, item.variantId))
          .limit(1);

        if (variantRows.length > 0 && item.quantity > 0) {
          await tx
            .update(productVariants)
            .set({
              stockQty: sql`${productVariants.stockQty} + ${item.quantity}`,
              updatedAt: new Date(),
            })
            .where(eq(productVariants.id, item.variantId));

          await tx.insert(stockMovements).values({
            variantId: item.variantId,
            productId: item.productId,
            changeQty: item.quantity,
            reason: 'adjustment',
            reference: `Void ${order.receiptNumber}`,
            actorUid,
          });

          restoredUnits += item.quantity;
        }
      }

      await tx.delete(salesOrders).where(eq(salesOrders.id, saleId));
    });

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'POS_RECEIPT_DELETED',
      target: order.receiptNumber,
      details: `Deleted receipt ${order.receiptNumber} (${order.customerName}, ${settings.currencySymbol} ${order.totalZmw.toFixed(2)}) and restored ${restoredUnits} unit(s) to stock`,
    });

    return { deleted: true, receiptNumber: order.receiptNumber };
  } catch (error: any) {
    console.error('Failed to delete receipt:', error);
    throw new Error(error?.message || 'Failed to delete receipt.', { cause: error });
  }
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function getLusakaMonthKey(dateInput: Date | string): string {
  const lusakaOffsetMs = 2 * 60 * 60 * 1000;
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const d = new Date(parsed.getTime() + lusakaOffsetMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export async function getOperationalSummary() {
  try {
    const now = new Date();
    // Africa/Lusaka is UTC+2 (no DST)
    const lusakaOffsetMs = 2 * 60 * 60 * 1000;
    const lusakaNow = new Date(now.getTime() + lusakaOffsetMs);
    const todayStartMs =
      Date.UTC(lusakaNow.getUTCFullYear(), lusakaNow.getUTCMonth(), lusakaNow.getUTCDate()) -
      lusakaOffsetMs;

    const [
      activeProducts,
      allVariants,
      allSales,
      allSaleItems,
      allOnlineOrders,
      allOnlineOrderItems,
      allCustomers,
      allExpenses,
      allReturns,
      allSupplierPurchases,
      recentFeedNotifications,
    ] = await Promise.all([
      db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.isActive, true)),
      db
        .select({
          id: productVariants.id,
          productId: productVariants.productId,
          productName: products.name,
          sku: products.sku,
          size: productVariants.size,
          colour: productVariants.colour,
          stockQty: productVariants.stockQty,
          reorderLevel: productVariants.reorderLevel,
          updatedAt: productVariants.updatedAt,
        })
        .from(productVariants)
        .innerJoin(products, eq(productVariants.productId, products.id))
        .where(eq(products.isActive, true)),
      db
        .select({
          id: salesOrders.id,
          receiptNumber: salesOrders.receiptNumber,
          customerName: salesOrders.customerName,
          paymentMethod: salesOrders.paymentMethod,
          totalZmw: salesOrders.totalZmw,
          cashierUid: salesOrders.cashierUid,
          createdAt: salesOrders.createdAt,
        })
        .from(salesOrders)
        .orderBy(desc(salesOrders.createdAt)),
      db
        .select({
          saleId: saleItems.saleId,
          productId: saleItems.productId,
          productName: saleItems.productName,
          category: saleItems.category,
          quantity: saleItems.quantity,
          lineTotalZmw: saleItems.lineTotalZmw,
        })
        .from(saleItems),
      db
        .select({
          id: onlineOrders.id,
          orderRef: onlineOrders.orderRef,
          customerName: onlineOrders.customerName,
          paymentMethod: onlineOrders.paymentMethod,
          paymentStatus: onlineOrders.paymentStatus,
          totalZmw: onlineOrders.totalZmw,
          linkedSaleId: onlineOrders.linkedSaleId,
          paidAt: onlineOrders.paidAt,
          createdAt: onlineOrders.createdAt,
        })
        .from(onlineOrders)
        .orderBy(desc(onlineOrders.createdAt)),
      db
        .select({
          orderId: onlineOrderItems.orderId,
          productId: onlineOrderItems.productId,
          productName: onlineOrderItems.productName,
          category: onlineOrderItems.category,
          quantity: onlineOrderItems.quantity,
          lineTotalZmw: onlineOrderItems.lineTotalZmw,
        })
        .from(onlineOrderItems),
      db.select({ id: customers.id }).from(customers),
      db
        .select({
          id: expenses.id,
          category: expenses.category,
          vendor: expenses.vendor,
          description: expenses.description,
          receiptRef: expenses.receiptRef,
          paymentMethod: expenses.paymentMethod,
          amountZmw: expenses.amountZmw,
          expenseDate: expenses.expenseDate,
          createdAt: expenses.createdAt,
        })
        .from(expenses)
        .orderBy(desc(expenses.createdAt)),
      db.select({ refundAmountZmw: returnsRecords.refundAmountZmw }).from(returnsRecords),
      db
        .select({
          id: supplierPurchases.id,
          purchaseRef: supplierPurchases.purchaseRef,
          companyName: suppliers.companyName,
          itemSummary: supplierPurchases.itemSummary,
          amountZmw: supplierPurchases.amountZmw,
          paidZmw: supplierPurchases.paidZmw,
          status: supplierPurchases.status,
          purchaseDate: supplierPurchases.purchaseDate,
          createdAt: supplierPurchases.createdAt,
        })
        .from(supplierPurchases)
        .leftJoin(suppliers, eq(supplierPurchases.supplierId, suppliers.id))
        .orderBy(desc(supplierPurchases.createdAt)),
      db
        .select({
          id: notificationsFeed.id,
          category: notificationsFeed.category,
          severity: notificationsFeed.severity,
          title: notificationsFeed.title,
          body: notificationsFeed.body,
          targetDepartment: notificationsFeed.targetDepartment,
          createdAt: notificationsFeed.createdAt,
        })
        .from(notificationsFeed)
        .orderBy(desc(notificationsFeed.createdAt))
        .limit(8),
    ]);

    const totalStockUnits = allVariants.reduce((sum, v) => sum + v.stockQty, 0);
    const lowStockVariants = allVariants
      .filter((v) => v.stockQty <= v.reorderLevel)
      .sort((a, b) => a.stockQty - b.stockQty);
    const lowStockCount = lowStockVariants.length;

    // Paid online orders that have NOT already generated a linked salesOrders row
    const unlinkedPaidOnlineOrders = allOnlineOrders.filter(
      (ord) => ord.paymentStatus === 'paid' && ord.linkedSaleId == null
    );
    const unlinkedPaidOrderIdSet = new Set(unlinkedPaidOnlineOrders.map((o) => o.id));

    // 1. Total revenue & 4. Total orders & Today's sales (no double counting!)
    let totalRevenueZmw = 0;
    let todaySalesZmw = 0;
    let todayOrdersCount = 0;

    for (const sale of allSales) {
      totalRevenueZmw += sale.totalZmw;
      if (new Date(sale.createdAt).getTime() >= todayStartMs) {
        todaySalesZmw += sale.totalZmw;
        todayOrdersCount += 1;
      }
    }

    for (const ord of unlinkedPaidOnlineOrders) {
      totalRevenueZmw += ord.totalZmw;
      const orderTime = new Date(ord.paidAt || ord.createdAt).getTime();
      if (orderTime >= todayStartMs) {
        todaySalesZmw += ord.totalZmw;
        todayOrdersCount += 1;
      }
    }

    const totalOrdersCount = allSales.length + unlinkedPaidOnlineOrders.length;

    // 2. Total expenses & 3. Net profit
    const totalExpensesZmw = allExpenses.reduce((sum, e) => sum + e.amountZmw, 0);
    const totalRefundsZmw = allReturns.reduce((sum, r) => sum + r.refundAmountZmw, 0);
    const netProfitZmw = totalRevenueZmw - totalExpensesZmw - totalRefundsZmw;

    // 6. Outstanding payments (pending/processing online orders + unpaid supplier payables)
    const pendingOnlineOrders = allOnlineOrders.filter(
      (ord) => ord.paymentStatus === 'pending' || ord.paymentStatus === 'processing'
    );
    const outstandingOnlineOrdersZmw = pendingOnlineOrders.reduce(
      (sum, ord) => sum + ord.totalZmw,
      0
    );

    const unpaidSuppliers = allSupplierPurchases.filter(
      (p) => p.status !== 'paid' && p.amountZmw - p.paidZmw > 0.005
    );
    const outstandingSuppliersZmw = unpaidSuppliers.reduce(
      (sum, p) => sum + Math.max(0, p.amountZmw - p.paidZmw),
      0
    );
    const outstandingPaymentsZmw = outstandingOnlineOrdersZmw + outstandingSuppliersZmw;

    // 7. Best-selling products (from saleItems + any unlinked paid onlineOrderItems)
    const productStatsMap = new Map<string, BestSellingProductMetric>();
    const addSoldLine = (line: {
      productId: number;
      productName: string;
      category: string;
      quantity: number;
      lineTotalZmw: number;
    }) => {
      const key = line.productId > 0 ? String(line.productId) : line.productName;
      const existing = productStatsMap.get(key);
      if (existing) {
        existing.unitsSold += line.quantity;
        existing.revenueZmw += line.lineTotalZmw;
      } else {
        productStatsMap.set(key, {
          productId: line.productId,
          productName: line.productName,
          category: line.category,
          unitsSold: line.quantity,
          revenueZmw: line.lineTotalZmw,
        });
      }
    };

    for (const item of allSaleItems) {
      addSoldLine(item);
    }
    for (const item of allOnlineOrderItems) {
      if (unlinkedPaidOrderIdSet.has(item.orderId)) {
        addSoldLine(item);
      }
    }

    const bestSellingProducts: BestSellingProductMetric[] = Array.from(productStatsMap.values())
      .map((entry) => ({
        ...entry,
        revenueZmw: Number(entry.revenueZmw.toFixed(2)),
      }))
      .sort((a, b) => b.revenueZmw - a.revenueZmw || b.unitsSold - a.unitsSold)
      .slice(0, 5);

    // 8. Monthly sales graph (last 6 calendar months in Africa/Lusaka)
    const monthlyPoints: MonthlySalesPoint[] = [];
    const monthBucketMap = new Map<string, MonthlySalesPoint>();
    const baseYear = lusakaNow.getUTCFullYear();
    const baseMonth = lusakaNow.getUTCMonth();

    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(baseYear, baseMonth - offset, 1));
      const yr = d.getUTCFullYear();
      const mo = d.getUTCMonth();
      const monthKey = `${yr}-${String(mo + 1).padStart(2, '0')}`;
      const point: MonthlySalesPoint = {
        monthKey,
        label: MONTH_SHORT_NAMES[mo] ?? monthKey,
        year: yr,
        revenueZmw: 0,
        expensesZmw: 0,
        ordersCount: 0,
      };
      monthlyPoints.push(point);
      monthBucketMap.set(monthKey, point);
    }

    for (const sale of allSales) {
      const bucket = monthBucketMap.get(getLusakaMonthKey(sale.createdAt));
      if (bucket) {
        bucket.revenueZmw += sale.totalZmw;
        bucket.ordersCount += 1;
      }
    }

    for (const ord of unlinkedPaidOnlineOrders) {
      const bucket = monthBucketMap.get(getLusakaMonthKey(ord.paidAt || ord.createdAt));
      if (bucket) {
        bucket.revenueZmw += ord.totalZmw;
        bucket.ordersCount += 1;
      }
    }

    for (const exp of allExpenses) {
      const expMonthKey =
        typeof exp.expenseDate === 'string' && /^\d{4}-\d{2}/.test(exp.expenseDate)
          ? exp.expenseDate.slice(0, 7)
          : getLusakaMonthKey(exp.createdAt);
      const bucket = monthBucketMap.get(expMonthKey);
      if (bucket) {
        bucket.expensesZmw += exp.amountZmw;
      }
    }

    const monthlySales = monthlyPoints.map((pt) => ({
      ...pt,
      revenueZmw: Number(pt.revenueZmw.toFixed(2)),
      expensesZmw: Number(pt.expensesZmw.toFixed(2)),
    }));

    // 9. Recent transactions (POS sales, online orders, expenses merged descending)
    const txList: RecentDashboardTransaction[] = [];

    for (const sale of allSales.slice(0, 10)) {
      const isOnlineLinked = sale.cashierUid === 'online-storefront';
      txList.push({
        id: `sale-${sale.id}`,
        kind: isOnlineLinked ? 'online_paid' : 'pos_sale',
        reference: sale.receiptNumber,
        title: sale.customerName || 'Walk-in Customer',
        channel: isOnlineLinked ? 'Online Store' : 'POS',
        paymentMethod: sale.paymentMethod,
        status: 'paid',
        amountZmw: Number(sale.totalZmw.toFixed(2)),
        createdAt: sale.createdAt.toISOString(),
        targetDepartment: isOnlineLinked ? 'payments' : 'pos',
      });
    }

    for (const ord of allOnlineOrders.slice(0, 10)) {
      if (ord.paymentStatus === 'paid' && ord.linkedSaleId != null) continue;
      txList.push({
        id: `online-${ord.id}`,
        kind: ord.paymentStatus === 'paid' ? 'online_paid' : 'online_order',
        reference: ord.orderRef,
        title: ord.customerName || 'Online Customer',
        channel: 'Online Store',
        paymentMethod: ord.paymentMethod,
        status: ord.paymentStatus,
        amountZmw: Number(ord.totalZmw.toFixed(2)),
        createdAt: ord.createdAt.toISOString(),
        targetDepartment: 'payments',
      });
    }

    for (const exp of allExpenses.slice(0, 8)) {
      txList.push({
        id: `expense-${exp.id}`,
        kind: 'expense',
        reference: exp.receiptRef || `EXP-${exp.id}`,
        title: exp.vendor ? `${exp.vendor} — ${exp.description}` : exp.description,
        channel: exp.category,
        paymentMethod: exp.paymentMethod,
        status: 'expense',
        amountZmw: Number((-Math.abs(exp.amountZmw)).toFixed(2)),
        createdAt: exp.createdAt.toISOString(),
        targetDepartment: 'accounting',
      });
    }

    const recentTransactions = txList
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8);

    // 10. Business alerts (real low/zero stock, pending online payments, unpaid suppliers, system feed)
    const businessAlerts: BusinessAlertItem[] = [];

    for (const variant of lowStockVariants.slice(0, 4)) {
      const isOut = variant.stockQty <= 0;
      businessAlerts.push({
        id: `stock-${variant.id}`,
        severity: isOut ? 'critical' : 'warning',
        category: 'stock',
        title: isOut
          ? `Out of stock: ${variant.productName}`
          : `Low stock: ${variant.productName}`,
        detail: `${variant.size} / ${variant.colour} (${variant.sku}) — ${variant.stockQty} left (reorder at ${variant.reorderLevel})`,
        targetDepartment: 'inventory',
        createdAt: variant.updatedAt.toISOString(),
      });
    }

    for (const ord of pendingOnlineOrders.slice(0, 2)) {
      businessAlerts.push({
        id: `payment-${ord.id}`,
        severity: 'warning',
        category: 'payment',
        title: `Awaiting payment: ${ord.orderRef}`,
        detail: `${ord.customerName} — K${ord.totalZmw.toFixed(2)} (${ord.paymentStatus})`,
        targetDepartment: 'payments',
        createdAt: ord.createdAt.toISOString(),
      });
    }

    for (const sup of unpaidSuppliers.slice(0, 2)) {
      const balance = Math.max(0, sup.amountZmw - sup.paidZmw);
      businessAlerts.push({
        id: `supplier-${sup.id}`,
        severity: 'warning',
        category: 'supplier',
        title: `Supplier balance: ${sup.companyName || sup.purchaseRef}`,
        detail: `${sup.purchaseRef} (${sup.itemSummary}) — K${balance.toFixed(2)} owing`,
        targetDepartment: 'suppliers',
        createdAt: sup.createdAt.toISOString(),
      });
    }

    const allowedDepartments = new Set<string>([
      'overview',
      'pos',
      'inventory',
      'crm',
      'accounting',
      'payments',
      'orders',
      'store',
      'feedback',
      'suppliers',
      'loyalty',
      'returns',
      'employees',
      'reports',
      'notifications',
      'audit-log',
      'system-updates',
      'settings',
    ]);

    for (const note of recentFeedNotifications) {
      if (businessAlerts.length >= 8) break;
      if (note.category === 'low_stock' && lowStockVariants.length > 0) continue;
      const mappedDept = allowedDepartments.has(note.targetDepartment)
        ? (note.targetDepartment as DepartmentId)
        : 'notifications';
      businessAlerts.push({
        id: `feed-${note.id}`,
        severity:
          note.severity === 'critical'
            ? 'critical'
            : note.severity === 'warning'
              ? 'warning'
              : 'info',
        category: note.category === 'low_stock' ? 'stock' : 'system',
        title: note.title,
        detail: note.body,
        targetDepartment: mappedDept,
        createdAt: note.createdAt.toISOString(),
      });
    }

    return {
      totalStockUnits,
      lowStockCount,
      variantCount: allVariants.length,
      totalSalesCount: allSales.length,
      totalSalesRevenueZmw: Number(totalRevenueZmw.toFixed(2)),
      totalRevenueZmw: Number(totalRevenueZmw.toFixed(2)),
      totalExpensesZmw: Number(totalExpensesZmw.toFixed(2)),
      totalRefundsZmw: Number(totalRefundsZmw.toFixed(2)),
      totalOrdersCount,
      todaySalesZmw: Number(todaySalesZmw.toFixed(2)),
      todayOrdersCount,
      totalProductsCount: activeProducts.length,
      totalCustomersCount: allCustomers.length,
      netProfitZmw: Number(netProfitZmw.toFixed(2)),
      outstandingPaymentsZmw: Number(outstandingPaymentsZmw.toFixed(2)),
      outstandingOnlineOrdersZmw: Number(outstandingOnlineOrdersZmw.toFixed(2)),
      outstandingOnlineOrdersCount: pendingOnlineOrders.length,
      outstandingSuppliersZmw: Number(outstandingSuppliersZmw.toFixed(2)),
      outstandingSuppliersCount: unpaidSuppliers.length,
      bestSellingProducts,
      monthlySales,
      recentTransactions,
      businessAlerts: businessAlerts.slice(0, 8),
    };
  } catch (error) {
    console.error('Failed to compute operational summary:', error);
    return {
      totalStockUnits: 0,
      lowStockCount: 0,
      variantCount: 0,
      totalSalesCount: 0,
      totalSalesRevenueZmw: 0,
      totalRevenueZmw: 0,
      totalExpensesZmw: 0,
      totalRefundsZmw: 0,
      totalOrdersCount: 0,
      todaySalesZmw: 0,
      todayOrdersCount: 0,
      totalProductsCount: 0,
      totalCustomersCount: 0,
      netProfitZmw: 0,
      outstandingPaymentsZmw: 0,
      outstandingOnlineOrdersZmw: 0,
      outstandingOnlineOrdersCount: 0,
      outstandingSuppliersZmw: 0,
      outstandingSuppliersCount: 0,
      bestSellingProducts: [],
      monthlySales: [],
      recentTransactions: [],
      businessAlerts: [],
    };
  }
}

export async function findLowStockVariantsByIds(variantIds: number[]): Promise<
  Array<{
    variantId: number;
    productName: string;
    sku: string;
    size: string;
    colour: string;
    stockQty: number;
    reorderLevel: number;
  }>
> {
  if (variantIds.length === 0) return [];
  const rows = await db
    .select({
      variantId: productVariants.id,
      productName: products.name,
      sku: products.sku,
      size: productVariants.size,
      colour: productVariants.colour,
      stockQty: productVariants.stockQty,
      reorderLevel: productVariants.reorderLevel,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(and(inArray(productVariants.id, variantIds), eq(products.isActive, true)));

  return rows.filter((r) => r.stockQty <= r.reorderLevel);
}

