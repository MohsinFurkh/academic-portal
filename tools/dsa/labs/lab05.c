// Lab 5. Build a BST with distinct keys, then visit it in three orders.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
    int key;
    struct Node *left, *right;
} Node;

static bool insert(Node **link, int key) {
    while (*link) {
        Node *p = *link;
        if (p->key == key) return false;
        link = key < p->key ? &p->left : &p->right;
    }
    Node *leaf = malloc(sizeof *leaf);
    if (!leaf) return false;
    *leaf = (Node){key, NULL, NULL};
    *link = leaf;
    return true;
}

enum Order { PRE, IN, POST };
static void visit(const Node *p, enum Order order) {
    if (!p) return;
    if (order == PRE) printf(" %d", p->key);
    visit(p->left, order);
    if (order == IN) printf(" %d", p->key);
    visit(p->right, order);
    if (order == POST) printf(" %d", p->key);
}

static void destroy(Node *p) {
    if (!p) return;
    destroy(p->left);
    destroy(p->right);
    free(p);
}

int main(void) {
    int keys[] = {4, 2, 6, 1, 3, 5, 7};
    Node *root = NULL;
    for (size_t i = 0; i < sizeof keys / sizeof keys[0]; ++i) {
        if (!insert(&root, keys[i])) {
            destroy(root);
            return EXIT_FAILURE;
        }
    }
    printf("Inorder:");
    visit(root, IN);
    printf("\nPreorder:");
    visit(root, PRE);
    printf("\nPostorder:");
    visit(root, POST);
    putchar('\n');
    destroy(root);
    return EXIT_SUCCESS;
}
