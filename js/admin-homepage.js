// Handles cashier dashboard navigation and transaction table filtering.
document.addEventListener("DOMContentLoaded", function() {
    const sidebarLinks = document.querySelectorAll(".sidebar-link[data-section]");
    const contentSections = document.querySelectorAll(".content-section");
    const notificationButton = document.getElementById("notificationButton");

    function showSection(sectionId) {
        contentSections.forEach((section) => {
            section.classList.toggle("active", section.id === sectionId);
        });
        sidebarLinks.forEach((link) => {
            link.classList.toggle("active", link.dataset.section === sectionId);
        });
    }

    sidebarLinks.forEach((link) => {
        link.addEventListener("click", () => showSection(link.dataset.section));
    });

    if (notificationButton) {
        notificationButton.addEventListener("click", () => showSection("notifications"));
    }

    const searchInput = document.getElementById("transactionSearch");
    const filterSelect = document.getElementById("statusFilter");
    const transactionTable = document.getElementById("transactionTable");
    const noTransactions = document.getElementById("noTransactions");
    if (!searchInput || !filterSelect || !transactionTable) return;

    function filterTransactions() {
        const searchValue = searchInput.value.toLowerCase().trim();
        const selectedStatus = filterSelect.value;
        let visibleCount = 0;

        transactionTable.querySelectorAll("tbody tr").forEach((row) => {
            const matchesSearch = row.textContent.toLowerCase().includes(searchValue);
            const matchesStatus = selectedStatus === "all" ||
                row.dataset.status === selectedStatus;
            const visible = matchesSearch && matchesStatus;
            row.style.display = visible ? "" : "none";
            if (visible) visibleCount += 1;
        });

        if (noTransactions) noTransactions.hidden = visibleCount > 0;
    }

    searchInput.addEventListener("input", filterTransactions);
    filterSelect.addEventListener("change", filterTransactions);
    document.addEventListener("transaction-data-updated", filterTransactions);
});
