import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  products,
  productVariants,
  saleItems,
  salesOrders,
  stockMovements,
  type Product,
  type ProductVariant,
  type SaleItem,
  type SalesOrder,
} from './schema.ts';
import { getBusinessSettings, recordAuditLog } from './repository.ts';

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
    category: 'clothes' | 'shoes' | 'bags';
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

export async function getOperationalSummary() {
  try {
    const [allVariants, allSales] = await Promise.all([
      db
        .select({
          stockQty: productVariants.stockQty,
          reorderLevel: productVariants.reorderLevel,
        })
        .from(productVariants)
        .innerJoin(products, eq(productVariants.productId, products.id))
        .where(eq(products.isActive, true)),
      db.select().from(salesOrders),
    ]);

    const totalStockUnits = allVariants.reduce((sum, v) => sum + v.stockQty, 0);
    const lowStockCount = allVariants.filter(
      (v) => v.stockQty <= v.reorderLevel
    ).length;
    const totalSalesRevenueZmw = allSales.reduce((sum, s) => sum + s.totalZmw, 0);

    return {
      totalStockUnits,
      lowStockCount,
      variantCount: allVariants.length,
      totalSalesCount: allSales.length,
      totalSalesRevenueZmw: Number(totalSalesRevenueZmw.toFixed(2)),
    };
  } catch (error) {
    console.error('Failed to compute operational summary:', error);
    return {
      totalStockUnits: 0,
      lowStockCount: 0,
      variantCount: 0,
      totalSalesCount: 0,
      totalSalesRevenueZmw: 0,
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

