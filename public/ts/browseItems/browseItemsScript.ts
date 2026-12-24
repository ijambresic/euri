import { cart } from "../cart.js";
import {
  updateNavSelectedItemsWorth,
  fetchedData,
  updateCoinListBasedOnFilter,
} from "./navigationAndFilterHandlers.js";
import { createIssueHtmlElement, renderCartListFromCart, updateItemUiToMatchCart } from "./htmlGenerator.js";
import { getTagInfo } from "./utils.js";
import { formatEuro } from "../money.js";
import type { IssueOnClient } from "../../../types.js";

// Global variables
cart
  .load()
  .then(() => {
    updateNavSelectedItemsWorth();
  })
  .catch((error) => console.error("Could not load the cart.", error));

// DOM elements
const iconButtons = document.querySelectorAll(".iconButton");
const sendOrderButton = document.querySelector(".sendOrderButton") as HTMLButtonElement;
const clearOrderButton = document.querySelector(".clearOrderButton") as HTMLButtonElement;
const selectionMode = document.getElementById("selectionMode") as HTMLSelectElement;
const selectionModeHint = document.getElementById("selectionModeHint") as HTMLElement;
const modeIndicator = document.getElementById("selectionModeIndicator") as HTMLElement;

selectionMode.value = cart.returning ? "return" : "sale";
modeIndicator.textContent = cart.returning ? "↩ Povrat" : "Rezervacija";
document.body.classList.toggle("returnMode", cart.returning);
sendOrderButton.textContent = cart.returning ? "↩️ Evidentiraj povrat" : "💵 Rezerviraj";
selectionModeHint.textContent = cart.returning
  ? "Odaberi vraćene kovanice, zatim u Odabrano potvrdi povrat i povećaj zalihu."
  : "Odaberi kovanice za rezervaciju.";
selectionMode.addEventListener("change", () => {
  localStorage.setItem("euroSelectionMode", selectionMode.value);
  window.location.reload();
});

// Event listeners
window.addEventListener("resize", () => {
  setItemTextInfoMaxWidth();
});
iconButtons.forEach((iconButton) => {
  iconButton.addEventListener("click", handleIconButtonClick);
});
sendOrderButton.addEventListener("click", async () => {
  if (cart.sending || cart.getItems().length === 0) {
    console.log("Cart is empty");
    return;
  }

  if (cart.returning && !confirm(`Potvrdi povrat ${cart.getItemCount()} kovanica u vrijednosti ${formatEuro(cart.getPrice())} i povećanje zalihe.`)) return;
  cart.sending = true;
  sendOrderButton.disabled = true;
  clearOrderButton.disabled = true;
  selectionMode.disabled = true;
  try {
    if (cart.returning) {
      const error = await cart.sendReturns();
      if (error) {
        renderCartListFromCart();
        updateNavSelectedItemsWorth();
        alert(error);
        return;
      }
    } else if (await cart.sendOrder()) {
      alert("Greška prilikom slanja narudžbe. Pokušajte ponovo.");
      return;
    }
    alert(cart.returning ? "Povrat je evidentiran i zaliha ažurirana." : "Narudžba uspješno poslana.");
    cart.clear();
    window.location.reload();
  } finally {
    cart.sending = false;
    sendOrderButton.disabled = false;
    clearOrderButton.disabled = false;
    selectionMode.disabled = false;
  }
});
clearOrderButton.addEventListener("click", () => {
  if (cart.sending) return;
  cart.clear();
  window.location.reload();
});

// Event handlers

// Handle button click, call the appropriate function based on the button type
export function handleIconButtonClick(event: Event) {
  if (cart.sending) return;
  const target = event.target as HTMLElement;
  const iconButton = target.closest(".iconButton") as HTMLElement;
  const itemContainer = iconButton?.closest(".itemContainer") as HTMLElement;

  if (!itemContainer) return;

  const coinItem = itemContainer.querySelector(".item") as HTMLElement;

  // Get the data about the coin and its issues
  const { coin, issues } = getCoinAndIssuesFromHtmlElement(coinItem);

  if (issues === undefined) {
    console.error("Issues not found in the fetched data or in the cart");
    return;
  }

  // Figure out if the button is an add || remove || dropdown type
  const buttonType = iconButton.dataset.buttonType;
  console.log("buttonType:", buttonType);

  if (buttonType === "add") {
    const issueElement: HTMLElement | null =
      issues.length > 1 ? iconButton.closest(".issue") : null;
    const issueId = issueElement ? issueElement.id : issues[0]?.id;

    const issue = issues.find((issue) => issue.id === issueId);

    if (!issue) {
      console.error("No issue found matching the id");
      return;
    }

    cart.add(coin, issue);

    // Update the UI
    updateItemUiToMatchCart(issueElement || coinItem, issue.id);

    // if it contains multiple issues, update the main item as well
    if (issues.length > 1) {
      updateItemUiToMatchCart(coinItem, issue.id);
    }

    // Update the total price in the nav
    updateNavSelectedItemsWorth();
  } else if (buttonType === "remove") {
    // Malo je cudno napravljeno jer se ovdje issue stavlja u .item, i id je id o issue-a, a ne coin-a
    const issueId = coinItem.dataset.issueId;

    if (issueId === undefined) {
      console.error("Issue id not found on the item");
      return;
    }

    const issue = issues.find((issue) => issue.id === issueId);

    if (!issue) {
      console.error("No issue found matching the id");
      return;
    }

    const hasSomeLeft = cart.remove(issue);

    if (!hasSomeLeft) {
      // delete the item from the DOM
      itemContainer.remove();
    } else {
      // Update the values on the element
      updateItemUiToMatchCart(coinItem, issue.id);
    }

    // Update the total price in the nav
    updateNavSelectedItemsWorth();
  } else if (buttonType === "dropdown") {
    const issuesContainer = itemContainer.querySelector(".issues");

    if (!issuesContainer) return;

    if (issuesContainer.innerHTML !== "") {
      issuesContainer.innerHTML = "";
    } else {
      // Create coin issue elements
      for (let i = 0; i < issues.length; i++) {
        const issue = createIssueHtmlElement(issues[i]);

        issuesContainer.appendChild(issue);

        if (i === issues.length - 1) issue.style.marginBottom = "1rem";
      }
    }
  }
}
export function handlePrimaryTagClick(event: Event) {
  const tag = (event.target as HTMLElement).closest(".primary");
  const tagText = tag?.textContent;

  if (!tagText) return;

  const tagInfo = getTagInfo(tagText);

  if (!tagInfo) return;

  updateCoinListBasedOnFilter(tagInfo.type, tagInfo.id).catch(console.error);
}

// Functions
function getCoinAndIssuesFromHtmlElement(coinItemHtmlElement: HTMLElement) {
  const itemId = coinItemHtmlElement.id;
  const selectedIssue = cart.getIssue(coinItemHtmlElement.dataset.issueId ?? "");
  if (selectedIssue?.coin._id === itemId) {
    return { coin: selectedIssue.coin, issues: [selectedIssue.issue] };
  }

  // Find the coin data in the fetched data or in the cart
  const coinInFetchedData = fetchedData?.coinList.find((coin) => coin._id === itemId);

  if (coinInFetchedData !== undefined) {
    const issueIds = coinInFetchedData.issueIds;
    const issues = issueIds
      .map((issueId) => fetchedData!.issues.get(issueId))
      .filter((issue): issue is IssueOnClient => issue !== undefined);
    return { coin: coinInFetchedData, issues };
  } else {
    const itemInCart = cart.getItems().find((item) => item.coin._id === itemId);

    if (itemInCart === undefined) {
      console.error("Coin not found in the fetched data or in the cart");
      return { coin: undefined, issues: undefined };
    }

    const issues = [itemInCart.issue];
    return { coin: itemInCart.coin, issues };
  }
}

export function setItemTextInfoMaxWidth() {
  const selectedPage = document.querySelector(".selected a")?.id;

  if (selectedPage === undefined) return;

  const itemsContainer = document.querySelector(
    selectedPage === "browseHref" ? "#itemsList" : "#cartList"
  )!;

  const itemTextInfo = itemsContainer.querySelectorAll(
    ".itemTextInfo"
  ) as NodeListOf<HTMLDivElement>;

  const itemTextInfoArray = Array.from(itemTextInfo);

  const item = itemsContainer.querySelector(".item");

  if (item === null) return;

  const itemImage = item.querySelector(".itemImage");
  const iconButton = item.querySelector(".iconButton");

  const itemWidth = item.clientWidth || 0;
  const itemImageWidth = itemImage?.clientWidth || 0;
  const iconButtonWidth = iconButton?.clientWidth || 0;
  const maxWidth = itemWidth - itemImageWidth - iconButtonWidth - 64;

  console.log("maxWidth:", maxWidth);
  itemTextInfoArray.forEach((item) => (item.style.maxWidth = `${maxWidth}px`));
}
