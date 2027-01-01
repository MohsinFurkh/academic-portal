"""Sequence of 60 contact hours, with a stable URL for each lesson."""
UNITS = [
    ("I", "Introduction", "Storage, costs, arrays and C records", 12,
     "Choose a representation, account for the bytes it owns and predict how the cost of an operation changes with input size."),
    ("II", "Linked lists", "Pointers, sentinels and applications", 10,
     "Trace links before changing them. Build lists that can grow, reverse direction, represent nested expressions and add polynomials."),
    ("III", "Stacks and queues", "Order, expressions and scheduling", 10,
     "Use removal order to implement expression evaluators, job schedulers and graph traversals."),
    ("IV", "Trees", "Traversal, balance, search and heaps", 10,
     "Compare the shape of a tree with its search cost. Restore ordering and balance after an update, from AVL rotations to B-tree splits."),
    ("V", "Hash tables and graphs", "Collisions, paths and networks", 10,
     "Resolve collisions in a dictionary, represent a network and distinguish a minimum-cost connection from a shortest route."),
    ("VI", "Sorting and searching", "Comparison, recursion and complexity", 8,
     "Follow records through each sorting pass, reason about stability and space, then use sorted order to eliminate search candidates."),
]
SLUGS = """
choice storage compaction recursion asymptotics amortization array-addresses array-updates array-search records function-pointers unions-adt
singly-linked updates reverse-join doubly-linked circular header-sentinel generalized skip-list polynomials linked-adts
array-stack linked-stack postfix prefix-evaluation queues circular-queue deque priority-queue scheduling frontier
binary-trees traversals threading bst avl-insertion avl-deletion red-black b-tree-insertion b-tree-deletion heapsort
hash-functions chaining probing load-factor representations bfs dfs-components kruskal prim dijkstra
stability bubble selection insertion merge quicksort binary-search comparison-bound
""".split()
UNIT = [i for i, unit in enumerate(UNITS) for _ in range(unit[3])]
# Each experiment belongs to the corresponding lecture unit in My learning.
LAB_LINKS = [(7, 10, 12), (13, 14, 16, 17, 21), (23, 24, 25, 26), (27, 28, 29, 30, 31),
             (33, 34, 36), (42,), (43, 44, 45, 46), (47, 48, 49), (54, 55, 56, 57, 58), (9, 59, 60)]
LAB_UNITS = [UNIT[refs[-1] - 1] for refs in LAB_LINKS]
LEGACY = {"Arrays.html": "index.html#unit-I", "StacksQueues.html": "index.html#unit-III",
          "AlgorithmDesign.html": "index.html#unit-VI"}


def path(n, lab=False):
    i = (LAB_UNITS if lab else UNIT)[n - 1]
    name = f"Lab{n:02}.html" if lab else f"L{n:02}_{SLUGS[n-1]}.html"
    return f"Unit {UNITS[i][0]}/{name}"
