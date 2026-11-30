// ================================================================
// FILE: admin2.js
// Purpose: This file controls the alternate administrator view and purchase claim actions.
// The comments below explain the main functions and browser actions.
// ================================================================

// Loads the administrator's claim dashboard after the page is ready.
// It shows purchases and lets the administrator review and confirm item claims.
// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", function() {
    const sidebarLinks = document.querySelectorAll(".sidebar-link");
    const contentSections = document.querySelectorAll(".content-section");
    let purchases = [];

    // This function runs the 'showSection' operation.
    function showSection(sectionId) {
        sidebarLinks.forEach(function(link) {
            link.classList.toggle("active", link.dataset.section === sectionId);
        });
        contentSections.forEach(function(section) {
            section.classList.toggle("active", section.id === sectionId);
        });
    }

    sidebarLinks.forEach(function(link) {
        link.addEventListener("click", function() {
            showSection(this.dataset.section);
        });
    });

    document.querySelectorAll(".view-button").forEach(function(button) {
        button.addEventListener("click", function() {
            showSection(this.dataset.target);
        });
    });

    // This function runs the 'formatDate' operation.
    function formatDate(value) {
        if (!value) return "-";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? "-"
            : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    }

    // This function runs the 'updateSummary' operation.
    function updateSummary() {
        const claimed = purchases.filter(function(purchase) {
            return purchase.status === "Claimed";
        }).length;
        const unclaimed = purchases.length - claimed;

        document.getElementById("totalPurchases").textContent = purchases.length;
        document.getElementById("claimedPurchases").textContent = claimed;
        document.getElementById("unclaimedPurchases").textContent = unclaimed;
        document.getElementById("allTotal").textContent = purchases.length;
        document.getElementById("claimedTotal").textContent = claimed;
        document.getElementById("unclaimedTotal").textContent = unclaimed;
    }

    // This function runs the 'createRow' operation.
    function createRow(purchase, includeAction) {
        const row = document.createElement("tr");
        const values = [
            purchase.transactionId,
            purchase.orNumber || "—",
            purchase.studentId,
            purchase.studentName,
            purchase.item,
            purchase.quantity,
            formatDate(purchase.purchaseDate)
        ];
        values.forEach(function(value) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        if (!includeAction) {
            const claimDate = document.createElement("td");
            claimDate.textContent = formatDate(purchase.claimDate);
            row.appendChild(claimDate);
        }

        const statusCell = document.createElement("td");
        const status = document.createElement("span");
        status.className = "status " + purchase.status.toLowerCase();
        status.textContent = purchase.status;
        statusCell.appendChild(status);
        row.appendChild(statusCell);

        if (includeAction) {
            const actionCell = document.createElement("td");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "claim-button";
            button.dataset.id = purchase.itemId;
            button.textContent = "Mark as Claimed";
            actionCell.appendChild(button);
            row.appendChild(actionCell);
        }
        return row;
    }

    // This function runs the 'displayTable' operation.
    function displayTable(tableId, emptyId, records, includeAction) {
        const tableBody = document.getElementById(tableId);
        const emptyMessage = document.getElementById(emptyId);
        tableBody.replaceChildren();
        emptyMessage.style.display = records.length ? "none" : "block";
        records.forEach(function(purchase) {
            tableBody.appendChild(createRow(purchase, includeAction));
        });
    }

    // This function runs the 'searchRecords' operation.
    function searchRecords(records, searchValue) {
        const value = searchValue.toLowerCase().trim();
        return records.filter(function(purchase) {
            return [
                purchase.transactionId,
                purchase.orNumber,
                purchase.studentId,
                purchase.studentName,
                purchase.item
            ].join(" ").toLowerCase().includes(value);
        });
    }

    // This function runs the 'displayAllPurchases' operation.
    function displayAllPurchases() {
        displayTable(
            "allTableBody",
            "allEmpty",
            searchRecords(purchases, document.getElementById("allSearch").value),
            false
        );
    }

    // This function runs the 'displayUnclaimed' operation.
    function displayUnclaimed() {
        const unclaimed = purchases.filter(function(purchase) {
            return purchase.status === "Unclaimed";
        });
        displayTable(
            "unclaimedTableBody",
            "unclaimedEmpty",
            searchRecords(unclaimed, document.getElementById("unclaimedSearch").value),
            true
        );
    }

    // This function runs the 'displayClaimed' operation.
    function displayClaimed() {
        const claimed = purchases.filter(function(purchase) {
            return purchase.status === "Claimed";
        });
        displayTable(
            "claimedTableBody",
            "claimedEmpty",
            searchRecords(claimed, document.getElementById("claimedSearch").value),
            false
        );
    }

    // This function runs the 'refreshDashboard' operation.
    function refreshDashboard() {
        updateSummary();
        displayAllPurchases();
        displayUnclaimed();
        displayClaimed();
    }

    document.getElementById("allSearch").addEventListener("input", displayAllPurchases);
    document.getElementById("unclaimedSearch").addEventListener("input", displayUnclaimed);
    document.getElementById("claimedSearch").addEventListener("input", displayClaimed);

    const claimModal = document.getElementById("claimModal");
    let selectedPurchase = null;
    document.getElementById("unclaimedTableBody").addEventListener("click", function(event) {
        const button = event.target.closest(".claim-button");
        if (!button) return;

        selectedPurchase = purchases.find(function(purchase) {
            return String(purchase.itemId) === button.dataset.id;
        });
        if (!selectedPurchase) return;

        document.getElementById("modalTransaction").textContent = selectedPurchase.transactionId;
        document.getElementById("modalStudent").textContent = selectedPurchase.studentName;
        document.getElementById("modalItem").textContent = selectedPurchase.item;
        claimModal.classList.add("show");
    });

    // This function runs the 'closeClaimModal' operation.
    function closeClaimModal() {
        claimModal.classList.remove("show");
        selectedPurchase = null;
    }

    document.getElementById("cancelClaim").addEventListener("click", closeClaimModal);
    claimModal.addEventListener("click", function(event) {
        if (event.target === claimModal) closeClaimModal();
    });

    document.getElementById("confirmClaim").addEventListener("click", async function() {
        if (!selectedPurchase) return;

        const button = this;
        button.disabled = true;
        try {
            await Api.request("/api/claims/" + encodeURIComponent(selectedPurchase.itemId), {
                method: "PATCH",
                body: { status: "Claimed" }
            });
            selectedPurchase.status = "Claimed";
            selectedPurchase.claimDate = new Date().toISOString();
            closeClaimModal();
            refreshDashboard();
        } catch (error) {
            window.alert(error.message);
        } finally {
            button.disabled = false;
        }
    });

    Api.request("/api/claims").then(function(response) {
        purchases = response.claims;
        refreshDashboard();
    }).catch(function(error) {
        console.error("Could not load paid purchase records:", error);
        window.alert("Unable to load purchase records: " + error.message);
        refreshDashboard();
    });
});
