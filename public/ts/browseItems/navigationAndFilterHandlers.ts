import { createCoinHtmlElement, renderCartListFromCart } from "./htmlGenerator.js";
import { setItemTextInfoMaxWidth } from "./browseItemsScript.js";
import { getCountryFromId, getYearFromId } from "./utils.js";
import type { CoinOnClient, IssueOnClient } from "../../../types.js";
import { cart } from "../cart.js";
import { formatEuro } from "../money.js";

const adminNavigation = document.querySelector(".adminNavigation") as HTMLElement;
const titleButton = document.querySelector(".titleButton")!;
const navigationButtons = document.querySelectorAll("nav a")!;
const navSelectedItemsWorth = document.querySelector(".navSelectedItemsWorth")!;
const priceAndSendButton = document.getElementById("priceAndSendButton")!;
const cartSum = priceAndSendButton.querySelector(".cartSum")!;
const filterDropdowns = document.querySelectorAll(
  ".filtersContainer select"
)! as NodeListOf<HTMLSelectElement>;

const itemsList = document.getElementById("itemsList")!;
const cartList = document.getElementById("cartList")!;

export let fetchedData: {
  filter: string;
  coinList: CoinOnClient[];
  issues: Map<string, IssueOnClient>;
} | null = null;

titleButton.addEventListener("click", showAdminNavigation);
navigationButtons.forEach((button) => {
  button.addEventListener("click", handleNavigationButtonClick);
});
filterDropdowns.forEach((dropdown) => {
  dropdown.addEventListener("change", handleFilterDropdownChange);
});

function showAdminNavigation() {
  adminNavigation.hidden = !adminNavigation.hidden;
  titleButton.setAttribute("aria-expanded", String(!adminNavigation.hidden));
}
function handleNavigationButtonClick(event: Event) {
  const targetA = event.target as HTMLAnchorElement;

  navigationButtons.forEach((button) => {
    const parentLi = button.closest("li") as HTMLLIElement;

    if (button === targetA) {
      parentLi.classList.add("selected");
    } else {
      parentLi.classList.remove("selected");
    }
  });

  const selectedPage = targetA.id === "browseHref" ? "browse" : "cart";

  if (selectedPage === "browse") {
    itemsList.style.display = "flex";
    cartList.style.display = "none";
    priceAndSendButton.style.display = "none";

    const { filterType, filterValue } = getCurrentFilterFromDropdowns();

    if (!["year", "country"].includes(filterType) || filterValue === "") {
      console.error("Invalid filter type or value");
      return;
    }

    updateCoinListBasedOnFilter(filterType as "year" | "country", filterValue).catch(
      console.error,
    );
  } else {
    itemsList.style.display = "none";
    cartList.style.display = "flex";
    priceAndSendButton.style.display = "flex";

    renderCartListFromCart();
  }

  setItemTextInfoMaxWidth();
}
function handleFilterDropdownChange(event: Event) {
  const dropdownElement = event.target as HTMLSelectElement;

  if (dropdownElement.value === "") return;

  const filterType = dropdownElement.id === "countryDropdown" ? "country" : "year";
  const filterValue = dropdownElement.value;

  updateCoinListBasedOnFilter(filterType, filterValue).catch(console.error);
}

// FUNCTIONS
export async function updateCoinListBasedOnFilter(
  filterType: "year" | "country",
  filterValue: string
) {
  // fetch the data from the server
  fetchedData = await fetchCoins(filterType, filterValue);
  console.log(fetchedData);

  // Clear the itemsList
  itemsList.innerHTML = "";

  // Parse the new items and prepare for creating HTML elements
  const coinElementData = fetchedData.coinList
    .map((coin) => {
      const subgroup =
        filterType === "year"
          ? getCountryFromId(coin.countryId)
          : getYearFromId(coin.yearId);

      if (subgroup === undefined) {
        console.error("Subgroup not found");
        return null;
      }

      return {
        id: coin._id,
        imgSrc: coin.src,
        name: coin.name,
        subgroup: subgroup,
        issueList: coin.issueIds
          .map((issueId) => fetchedData?.issues.get(issueId))
          .filter((issue): issue is IssueOnClient => issue !== undefined),
      };
    })
    .filter((coinData) => coinData !== null)
    .sort((a, b) => a.subgroup.localeCompare(b.subgroup));

  // Add the new items
  coinElementData.forEach((coinData) => {
    const coinItemHtmlElement = createCoinHtmlElement(coinData);

    if (coinItemHtmlElement !== undefined) {
      itemsList.appendChild(coinItemHtmlElement);
    }
  });

  // set the filter dropdown to match the selected value
  setDropdownValues(filterType, filterValue);

  // Set the max width of the itemTextInfo elements
  setItemTextInfoMaxWidth();
}

async function fetchCoins(filterType: "year" | "country", filterValue: string) {
  const response = await fetch(`/coins/${filterType}/${filterValue}${cart.returning ? "?mode=return" : ""}`);

  if (!response.ok) {
    throw new Error("Failed to fetch the data");
  }

  const data = await response.json();

  // Convert the issues object to a Map
  data.issues = new Map(Object.entries(data.issues));

  return data as {
    filter: string;
    coinList: CoinOnClient[];
    issues: Map<string, IssueOnClient>;
  };
}

export function updateNavSelectedItemsWorth() {
  const moneyAmount = cart.getPrice();
  const qty = cart.getItemCount();

  navSelectedItemsWorth.textContent = `${cart.returning ? "↩ " : ""}${formatEuro(moneyAmount)} (${qty})`;
  cartSum.textContent = `${cart.returning ? "Vrijednost povrata" : "Total"} ${formatEuro(moneyAmount)} (${qty} kom)`;
}

function setDropdownValues(filterType: "year" | "country", filterValue: string) {
  // set the selected dropdown to the selected value
  const selectedDropdownId =
    filterType === "country" ? "countryDropdown" : "yearDropdown";

  const selectedDropdownElement = document.getElementById(
    selectedDropdownId
  ) as HTMLSelectElement;

  selectedDropdownElement.value = filterValue;

  // Set the other dropdown to the default value
  const otherDropdownId = filterType === "country" ? "yearDropdown" : "countryDropdown";
  const otherDropdownElement = document.getElementById(
    otherDropdownId
  ) as HTMLSelectElement;

  otherDropdownElement.value = "";
}

function getCurrentFilterFromDropdowns() {
  const dropdown = [...filterDropdowns].find((dropdown) => dropdown.value);

  if (dropdown) {
    const filterType = dropdown.id === "countryDropdown" ? "country" : "year";
    const filterValue = dropdown.value;
    return { filterType, filterValue };
  }

  return { filterType: "", filterValue: "" };
}
