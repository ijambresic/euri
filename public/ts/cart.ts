/*
    cart.getItems()
        vraca sve iteme koji su u cartu u formatu:
        [
            {
                coin: {
                    name,
                    src,
                    ...
                },
                issue: {
                    id,
                    name,
                    price,
                    limit   // koliko ih smije bit u cartu
                }
                amount  // koliko ovog issuea je trenutno u cartu
                total   // ukupna cijena za ove issuee
            },
            ...
        ]
*/

import type { CartItemOnClient, CoinOnClient, IssueOnClient } from "../../types";
import { priceInCents } from "./money.js";

type StoredCart = { [issueId: string]: number | string };
type ReturnRequests = {
  [issueId: string]: { id: string; quantity: number; unitPriceCents?: number };
};

// The cart as kept in localStorage: issue id -> amount.
function readStoredCart(key: string): StoredCart {
  return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
}

/**
 * Class representing a shopping cart.
 */
class Cart {
  #price: number;
  #list: { [issueId: string]: CartItemOnClient };
  #storageKey: string;
  readonly returning = localStorage.getItem("euroSelectionMode") === "return";
  sending = false;

  /**
   * Create a new shopping cart.
   */
  constructor() {
    this.#price = 0;
    this.#list = {};
    this.#storageKey = this.returning ? "euroReturnCart" : "euroCart";

    // see if localStorage exits, if not create it
    if (localStorage.getItem(this.#storageKey) === null) {
      localStorage.setItem(this.#storageKey, JSON.stringify({}));
    }
  }

  getPrice = (): number => this.#price / 100;

  getItems = () => {
    // Mozda napravit u buducnosti da se sortira po necem korisnom prije returna
    return Object.values(this.#list);
  };

  getIssue = (id: string) => {
    return this.#list[id];
  };

  getItemCount = () => {
    let count: number = 0;
    for (const issue of this.getItems()) {
      count += issue.amount;
    }
    return count;
  };

  add = (coin: CoinOnClient, issue: IssueOnClient) => {
    if (this.#list.hasOwnProperty(issue.id)) {
      if (this.#list[issue.id].amount >= issue.limit) {
        console.log("Limit dosegnut");
        return false;
      }

      this.#price += priceInCents(this.#list[issue.id].issue.price);
      this.#list[issue.id].amount++;
      this.#list[issue.id].total = priceInCents(this.#list[issue.id].issue.price) * this.#list[issue.id].amount / 100;

      const storageCart = readStoredCart(this.#storageKey);

      let num = parseInt(String(storageCart[issue.id] || "0"));
      num++;
      storageCart[issue.id] = num;
      localStorage.setItem(this.#storageKey, JSON.stringify(storageCart));
      return true;
    }
    if (issue.limit === 0) {
      console.log("Item nedostupan");
      return false;
    }

    this.#list[issue.id] = {
      coin,
      issue,
      amount: 1,
      total: priceInCents(issue.price) / 100,
    };
    const storageCart = readStoredCart(this.#storageKey);
    storageCart[issue.id] = "1";
    localStorage.setItem(this.#storageKey, JSON.stringify(storageCart));

    this.#price += priceInCents(issue.price);
    console.log(this.getItems());
    return true;
  };

  remove = (issue: IssueOnClient) => {
    if (!this.#list.hasOwnProperty(issue.id)) {
      console.log("Item nije u cartu");
      return false;
    }
    this.#price -= priceInCents(this.#list[issue.id].issue.price);
    this.#list[issue.id].amount--;
    this.#list[issue.id].total = priceInCents(this.#list[issue.id].issue.price) * this.#list[issue.id].amount / 100;

    const storageCart = readStoredCart(this.#storageKey);

    // TODO: jel bi bilo bolje zapisati #list.amount, tako da sigurno bude isto ko displayano
    let num = parseInt(String(storageCart[issue.id] || "0"));
    num--;
    storageCart[issue.id] = num;
    localStorage.setItem(this.#storageKey, JSON.stringify(storageCart));

    if (this.#list[issue.id].amount === 0) {
      delete this.#list[issue.id];

      // remove javascript object key
      delete storageCart[issue.id];
      localStorage.setItem(this.#storageKey, JSON.stringify(storageCart));

      return false;
    }
    return true;
  };

  removeAll = (issue: IssueOnClient) => {
    if (this.#list.hasOwnProperty(issue.id)) {
      this.#price -= priceInCents(this.#list[issue.id].issue.price) * this.#list[issue.id].amount;
      delete this.#list[issue.id];

      const storageCart = readStoredCart(this.#storageKey);

      delete storageCart[issue.id];

      localStorage.setItem(this.#storageKey, JSON.stringify(storageCart));
    }
  };

  clear = () => {
    this.#price = 0;
    this.#list = {};

    localStorage.setItem(this.#storageKey, JSON.stringify({}));
    if (this.returning) localStorage.removeItem("euroReturnRequests");
  };

  /**
   * Asynchronously sends an order to the server.
   *
   * The order is constructed from the `this.#list` object, where each key-value pair
   * represents an issueId and its corresponding amount.
   *
   * If the order is sent successfully, the method returns `false`.
   * If the order fails to send or a network error occurs, the method returns `true`.
   *
   * @async
   * @returns {Promise<boolean>} A promise that resolves with `false` if there wasn't an error, or `true` if the order failed to send or a network error occurred.
   */
  sendOrder = async (): Promise<boolean> => {
    try {
      if (this.#price === 0) {
        return false;
      }

      const order: { [issueId: string]: number } = {};

      // Construct the order object
      for (let [issueId, value] of Object.entries(this.#list)) {
        order[issueId] = value.amount;
      }

      // Send the order
      const response = await fetch("/order/add", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ order }),
      });

      const data = (await response.json()) as { error: boolean; message: string };

      if (!response.ok) {
        console.error("Error sending the order:", data.message);
      }

      return data.error;
    } catch (error) {
      console.error("Network error:", error);
      return true;
    }
  };

  sendReturns = async (): Promise<string | undefined> => {
    if (!this.returning) return "Odaberi način Povrat.";
    try {
      const requests: ReturnRequests =
        JSON.parse(localStorage.getItem("euroReturnRequests") ?? "{}");
      for (const item of this.getItems()) {
        const issueId = item.issue.id;
        if (requests[issueId]?.quantity !== item.amount) {
          const bytes = crypto.getRandomValues(new Uint8Array(12));
          const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
          requests[issueId] = {
            id, quantity: item.amount, unitPriceCents: priceInCents(item.issue.price),
          };
          localStorage.setItem("euroReturnRequests", JSON.stringify(requests));
        }
        const response = await fetch("/return", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ issueId, ...requests[issueId] }),
        });
        const result = await response.json();
        if (!response.ok || result.error) {
          if (result.code === "PRICE_CHANGED") {
            delete requests[issueId];
            localStorage.setItem("euroReturnRequests", JSON.stringify(requests));
            await this.load();
          }
          return result.message ?? "Povrat nije potvrđen. Ponovi slanje za dovršetak.";
        }
        this.removeAll(item.issue);
        delete requests[issueId];
        localStorage.setItem("euroReturnRequests", JSON.stringify(requests));
      }
    } catch (error) {
      console.error("Could not send return.", error);
      return "Slanje je prekinuto. Preostale stavke su sačuvane. Ponovi slanje za dovršetak.";
    }
  };

  load = async () => {
    this.#price = 0;
    this.#list = {};

    const response = await fetch(this.returning ? "/cart?mode=return" : "/cart", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: localStorage.getItem(this.#storageKey),
    });

    if (!response.ok) {
      console.error("Error loading order");
      return;
    }

    const data = (await response.json()) as {
      price: number;
      list: { [issueId: string]: CartItemOnClient };
    };
    console.log(data);
    this.#list = data.list;
    const requests: ReturnRequests = this.returning
      ? JSON.parse(localStorage.getItem("euroReturnRequests") ?? "{}") : {};
    for (const item of this.getItems()) {
      const pending = requests[item.issue.id];
      if (pending?.quantity === item.amount && pending.unitPriceCents !== undefined) {
        item.issue.price = String(pending.unitPriceCents / 100);
      }
      const totalCents = priceInCents(item.issue.price) * item.amount;
      item.total = totalCents / 100;
      this.#price += totalCents;
    }
    localStorage.setItem(this.#storageKey, JSON.stringify(
      Object.fromEntries(this.getItems().map((item) => [item.issue.id, item.amount]))
    ));
  };
}

export const cart = new Cart();
