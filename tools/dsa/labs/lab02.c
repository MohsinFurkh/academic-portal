// Lab 2. Update the link entering a node, even at the head.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct Node { int key; struct Node *next; } Node;

static Node **locate(Node **link, int key) {
    while (*link && (*link)->key < key)
        link = &(*link)->next;
    return link;
}

static bool insert(Node **head, int key) {
    Node **link = locate(head, key);
    Node *p = malloc(sizeof *p);
    if (!p) return false;
    *p = (Node){key, *link};
    *link = p;
    return true;
}

static bool erase(Node **head, int key) {
    Node **link = locate(head, key);
    Node *p = *link;
    if (!p || p->key != key) return false;
    *link = p->next;
    free(p);
    return true;
}

int main(void) {
    int keys[] = {7, 2, 5, 9};
    Node *head = NULL;
    bool ok = true;
    for (size_t i = 0; i < sizeof keys / sizeof keys[0]; ++i) {
        if (!insert(&head, keys[i])) {
            ok = false;
            break;
        }
    }
    if (ok) ok = erase(&head, 5);
    if (ok) {
        printf("List:");
        for (Node *p = head; p; p = p->next)
            printf(" %d", p->key);
        putchar('\n');
    }
    while (head) erase(&head, head->key);
    return ok ? EXIT_SUCCESS : EXIT_FAILURE;
}
