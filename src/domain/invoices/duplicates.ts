import type { InvoiceMeta } from "../model.ts"

type Identity = Pick<InvoiceMeta, "contentHash" | "invoiceNumber">

/** 两个维度任一相同即复用原件。先检查指纹，再检查票号。 */
export class InvoiceMatches<T> {
  private readonly hashes = new Map<string,T>()
  private readonly numbers = new Map<string,T>()

  add(identity: Identity, item: T) {
    const hash = identity.contentHash.trim(), number = identity.invoiceNumber.trim()
    if (hash && !this.hashes.has(hash)) this.hashes.set(hash,item)
    if (number && !this.numbers.has(number)) this.numbers.set(number,item)
  }

  find(identity: Identity) {
    return this.hashes.get(identity.contentHash.trim()) ?? this.numbers.get(identity.invoiceNumber.trim())
  }
}
