// Controls navigation for the cashier/staff transaction dashboard.
const sidebarLinks = document.querySelectorAll(".sidebar-link");
const contentSections = document.querySelectorAll(".content-section");

function showSection(sectionId) {
    contentSections.forEach(section => {
        section.classList.toggle("active", section.id === sectionId);
    });
    sidebarLinks.forEach(link => {
        link.classList.toggle("active", link.dataset.section === sectionId);
    });
}

sidebarLinks.forEach(link => {
    link.addEventListener("click", () => showSection(link.dataset.section));
});

document.querySelectorAll(".view-button[data-section]").forEach(button => {
    button.addEventListener("click", () => showSection(button.dataset.section));
});
