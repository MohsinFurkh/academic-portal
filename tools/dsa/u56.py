"""DSA Units V and VI. Lesson order follows the 10 + 8 contact hours."""
from dsa_model import L

LESSONS = [
    # 43
    L(
        "Hash functions and table indices",
        "A library desk scans a student ID and needs the matching loan record. How can a table with just 101 positions handle a universe of a million possible IDs?",
        [
            ("From a key to a bucket", "A dictionary stores key–value pairs. A hash function computes a number from the key, and a range reduction maps that number to a bucket between 0 and m − 1. With integer IDs, h(k) = k mod m is a simple starting point. The table reserves m buckets, independent of how many IDs exist in the key universe."),
            ("Equality still matters", "Equal keys must always reach the same bucket. Different keys can also reach the same bucket, a collision. Compare the entire key before accepting a record. Changing a stored key in place can leave it unreachable, so remove and reinsert it."),
            ("Choose a distribution", "A table of size 100 sends every ID ending in 42 to one bucket. A prime size such as 101 breaks this particular pattern. Judge a hash function on representative inputs by counting the keys per bucket and inspecting the longest chain."),
            ("Strings and cost", "The C function below folds unsigned bytes from left to right. Multiplying by 31 gives earlier bytes a different influence from later ones. The running value stays below 101 after each step. Reading a key of length k takes Θ(k) time even if the subsequent table probe takes constant time."),
        ],
        """#include <stddef.h>

// Input is a valid, null-terminated byte string.
size_t bucket(const char *key) {
    size_t h = 0;
    while (*key != '\\0') {
        h = (31 * h + (unsigned char)*key) % 101;
        ++key;
    }
    return h;
}""",
        ("Hash the ASCII strings AB and BA using the C function. Would a simple sum of bytes distinguish them?", [
            "ASCII codes for A and B are 65 and 66. Starting from zero, the first byte of AB leaves h = 65.",
            "For AB the next value is (31 × 65 + 66) mod 101 = 2081 mod 101 = 61.",
            "For BA the result is (31 × 66 + 65) mod 101 = 2111 mod 101 = 91.",
            "A byte sum gives 131 mod 101 = 30 for both orders. The rolling rule distinguishes this pair, though it can still collide on others.",
        ]),
        ("Place IDs 14, 22, 18 and 32 into five buckets. Which insertion first needs a collision rule?", [
            (["0 ·", "1 ·", "2 ·", "3 ·", "4 ·"], [], "Each cell shows its bucket number. All five start empty."),
            (["0 ·", "1 ·", "2 ·", "3 ·", "4 14"], [4], "14 = 2 × 5 + 4, so ID 14 belongs in bucket 4."),
            (["0 ·", "1 ·", "2 22", "3 ·", "4 14"], [2], "22 mod 5 = 2. Place 22 at index 2."),
            (["0 ·", "1 ·", "2 22", "3 18", "4 14"], [3], "18 mod 5 = 3. Three separate buckets now hold records."),
            (["0 ·", "1 ·", "2 22,32", "3 18", "4 14"], [2], "32 also hashes to 2. Keep both distinct IDs in the same bucket using a chain."),
        ]),
        [
            ("Where do 27 and 63 land with m = 9?", "27 mod 9 and 63 mod 9 both equal 0. Compare the keys to distinguish the records."),
            ("IDs 20201, 20301 and 20401 arrive. Compare bucket choices for m = 100 and m = 101.", "With 100 all three land in bucket 1. With 101 they have remainders 1, 0 and 100, so they spread across three buckets."),
            ("A directory treats Sam and SAM as the same name. What must change if its hash reads raw bytes?", "Apply the same case normalization during hashing and equality checks, including lookup and deletion. Otherwise logically equal names may be stored in different buckets."),
        ],
    ),
    # 44
    L(
        "Collisions and separate chaining",
        "A help desk stores open tickets by number. Two numbers lead to the same bucket, and closing one ticket must leave the other accessible. Let each bucket own a linked list.",
        [
            ("Two levels of storage", "An array holds m head pointers, initially null. A node stores its original key, a value and the next pointer. The chain at index i contains exactly the live entries whose hash is i. An empty bucket costs one pointer."),
            ("Lookup and replacement", "Hash once, then walk that chain comparing keys. A dictionary update replaces the value of an existing key. For a missing key, allocate a node, test for allocation failure, set its link to the old head and finally publish the new head."),
            ("Delete through the incoming link", "A pointer to a pointer can refer to the bucket head or to a preceding node’s next field. Redirect that link to the victim’s successor before freeing the victim. The same steps handle a head, a middle node and a one-node list."),
            ("Length controls cost", "For n entries, load factor α = n/m is the mean chain length. With uniform distribution and fixed-size keys, expected search takes Θ(1 + α). Putting every key in one bucket gives a linear worst case. Total space is Θ(m + n)."),
        ],
        """#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>

typedef struct Node {
    unsigned key;
    int value;
    struct Node *next;
} Node;

// Each live node is individually allocated.
bool erase(Node **heads, size_t m, unsigned key) {
    if (!heads || !m) return false;
    Node **link = &heads[key % m];
    while (*link && (*link)->key != key)
        link = &(*link)->next;
    if (!*link) return false;
    Node *victim = *link;
    *link = victim->next;
    free(victim);
    return true;
}""",
        ("Insert 9, 14, 4 and 11 into five buckets by prepending. How many comparisons find 14, and how does deleting it change the chain?", [
            "9, 14 and 4 all have remainder 4. Prepending gives 4 → 14 → 9. Bucket 1 holds 11.",
            "Search bucket 4. Key 4 fails the equality test and key 14 succeeds, for two comparisons.",
            "The incoming link to 14 is the next field of node 4. Point it at node 9, then free node 14.",
            "The resulting chain is 4 → 9. A second deletion of 14 should report that the key is absent.",
        ]),
        ("Follow the incoming link while removing 17 from bucket 2 of a five-bucket table.", [
            (["head[2]", "22", "17", "7", "∅"], [0], "The head pointer refers to node 22. The three keys share remainder 2."),
            (["head[2]", "22", "17", "7", "∅"], [1], "22 differs from 17. Advance the link variable to the address of 22.next."),
            (["head[2]", "22", "17", "7", "∅"], [1, 2], "The link now points to node 17. Save this node as the victim."),
            (["head[2]", "22", "7", "∅"], [1, 2], "Set 22.next to 17.next. Node 7 remains reachable from the bucket."),
            (["head[2]", "22", "7", "∅"], [2], "Free the detached node. A search for 7 still visits 22 and then 7."),
        ]),
        [
            ("Eight records occupy four buckets. Can a ninth record be stored?", "Yes, if allocation succeeds. A chain can grow beyond one node. Average length increases from 2 to 9/4."),
            ("A chain is 8 → 18 → 28. Which pointer changes when deleting 8? Which changes when deleting 28 first?", "Deleting 8 changes the bucket head to 18. Deleting 28 from the original list changes 18.next to null. Both operations free exactly one detached node."),
            ("Why can unconditional head insertion be constant time while dictionary insertion takes longer?", "Prepending a known new key only changes links after allocation. A dictionary must first check for an existing key to avoid duplicates. In a chain of length k, this can require k comparisons."),
        ],
    ),
    # 45
    L(
        "Open addressing and deletion",
        "A small device has room for a fixed array of records but no separate list nodes. A collision sends a key to another slot. How can a later lookup know when to stop?",
        [
            ("Probe sequences", "Open addressing keeps each live entry in a table slot. Linear probing visits (h(k) + i) mod m for i = 0, …, m − 1. It wraps at the end and examines every slot at most once. Consecutive occupied slots can form long clusters."),
            ("Three states", "An EMPTY slot has never held an entry since the last rebuild. A FULL slot has a key to compare. A DELETED slot, or tombstone, may precede another key on its probe path. Searches continue over tombstones and stop at an empty slot or after m probes."),
            ("Insert without duplicates", "Remember the first tombstone encountered while probing. Keep checking for the same key until an empty slot or a full cycle. Update an existing key in place. Otherwise reuse the saved tombstone, or use the empty slot if there was no tombstone."),
            ("Other collision strategies", "Quadratic probing uses offsets such as i² and may visit only part of the table. Double hashing uses a second hash for a stride. The stride must be relatively prime to m to reach every slot. Even with good hashing, open addressing slows as free slots disappear."),
        ],
        """#include <stddef.h>
typedef enum { EMPTY, FULL, DELETED } State;
typedef struct { unsigned key; State state; } Slot;

// Return m for a miss. The array has m slots.
size_t find(const Slot a[], size_t m, unsigned key) {
    if (m == 0) return 0;
    size_t p = key % m;
    for (size_t i = 0; i < m; ++i) {
        if (a[p].state == EMPTY) return m;
        if (a[p].state == FULL && a[p].key == key)
            return p;
        if (++p == m) p = 0;
    }
    return m;
}""",
        ("In a seven-slot table, insert 5, 12 and 19 using linear probing. Delete 12, then look for 19.", [
            "All three keys have home index 5. Key 5 occupies index 5 and key 12 advances to index 6.",
            "Key 19 sees both occupied slots and wraps to slot 0.",
            "Mark slot 6 DELETED. Searching for 19 now probes 5, 6 and 0 before matching.",
            "Marking slot 6 EMPTY would cut the search short and make the existing key appear missing.",
        ]),
        ("Insert 16 into a five-slot table, then delete 11 and look up 16 again.", [
            (["·", "6", "11", "·", "·"], [1], "16 mod 5 = 1. Slot 1 already contains 6."),
            (["·", "6", "11", "·", "·"], [2], "Probe slot 2. Key 11 is a second collision."),
            (["·", "6", "11", "16", "·"], [3], "Slot 3 is empty, so insert 16 here."),
            (["·", "6", "×", "16", "·"], [2], "Delete 11 and mark slot 2 with a tombstone ×."),
            (["·", "6", "×", "16", "·"], [1, 2], "Looking up 16 starts at slot 1. Keep going at × because it once held a key."),
            (["·", "6", "×", "16", "·"], [3], "The third probe finds 16. A future insertion may reuse slot 2."),
        ]),
        [
            ("For a table of size 8, list the first four linear probes starting at 6.", "The indices are 6, 7, 0 and 1. Modulo reduces 8 to 0."),
            ("A ten-slot table has no EMPTY cells but has two tombstones. How should an unsuccessful lookup finish?", "Limit the search to ten probes. Encountering a tombstone gives no proof of absence. A full cycle checks all candidate slots."),
            ("Double hashing starts at 1 in a table of size 12 with stride 4. Which slots are reachable? Suggest a better stride.", "The sequence repeats 1, 5, 9, 1. Since gcd(4, 12) = 4 it reaches only three slots. Stride 5 is coprime to 12 and reaches all twelve."),
        ],
    ),
    # 46
    L(
        "Load factor, resizing and symbol tables",
        "A compiler’s symbol table records the type and location of each declared name. As a program grows, how can the compiler keep lookups fast and still resolve a name declared in two different scopes?",
        [
            ("Measure occupancy", "For n live keys in m slots, α = n/m. Chaining can tolerate α greater than one. Open addressing needs free slots, and its probe lengths also depend on deleted slots. Track both live load and the fraction of slots that are full or deleted."),
            ("Rebuild with the new modulus", "A resize changes the mapping from a hash to its bucket. Allocate and initialize the new table, reinsert each live key using its new capacity, then replace the old table. Check for capacity overflow and allocation failure before changing the original table. A rebuild also removes tombstones."),
            ("Amortized cost", "Doubling when a fixed load threshold is exceeded means each rebuild moves Θ(n) records but can be charged to many preceding insertions. Across N insertions the geometric series of records moved is O(N). With well-distributed, fixed-size keys the expected amortized cost per insertion is O(1)."),
            ("Resolve a declaration", "A dictionary maps one key to one value. Use a stack of dictionaries for nested scopes. Reject duplicate declarations in the current scope, search from the innermost scope outward and discard that scope’s dictionary on exit. An outer binding becomes visible again. At depth d the lookup may query d tables."),
        ],
        """// Pseudocode for a new binding in the current scope
declare(name, type):
    table = scopes.top
    if table.contains(name):
        return DUPLICATE
    if (table.live + 1) / table.capacity > 0.75:
        fresh = allocate_checked(checked_double(table.capacity))
        if allocation_failed: return NO_SPACE
        for each live pair in table:
            reinsert(pair, fresh)
        replace_table(table, fresh)
    return table.insert(name, type)
// Use real division for the load test.""",
        ("Start with four slots and linear probing. Grow before an insertion would exceed 0.75 load. Insert 1, 5, 9 and 13.", [
            "The first three keys land in slots 1, 2 and 3. Load is 3/4. Equality with the threshold is allowed.",
            "The fourth insertion would give 4/4. Allocate eight empty slots before inserting it.",
            "Reinsert 1 at 1 and 5 at 5. Key 9 has home 1 and takes 2. The new positions depend on the new modulus.",
            "13 has home 5, then takes slot 6. Final load is 4/8 = 0.5.",
        ]),
        ("Trace symbol lookup as an inner scope declares its own x.", [
            (["outer x=int"], [0], "The outer dictionary maps x to int."),
            (["outer x=int", "inner ∅"], [1], "Enter a block by pushing a fresh dictionary. A lookup here would still find the outer x."),
            (["outer x=int", "inner x=char"], [1], "Declaring x in the new block is allowed. The current dictionary contains no earlier x."),
            (["outer x=int", "inner x=char"], [1], "Lookup checks the inner dictionary first and returns char. Redeclaring x in that same block would be an error."),
            (["outer x=int"], [0], "On block exit, discard the inner table. A new lookup returns int."),
        ]),
        [
            ("A table of capacity 20 has 11 live entries and 6 tombstones. What are the two loads?", "Live load is 11/20 = 0.55. Occupied-or-deleted load is 17/20 = 0.85. Even a moderate live load can hide long unsuccessful searches."),
            ("A key 37 was at its home slot in a table of size 8. What is its new home after resizing to 16? Repeat for 45.", "37 mod 8 and 37 mod 16 both give 5. Key 45 moves from home 5 to home 13. Recompute every home, even if some happen to stay the same."),
            ("What goes wrong if a table doubles above 0.5 load and halves below 0.5?", "A growth from 8 to 16 after the fifth insertion leaves load 5/16. Deleting one key can immediately shrink it to 8, and inserting it again forces growth. Use separated thresholds, for example grow above 0.75 and shrink below 0.25."),
        ],
    ),
    # 47
    L(
        "Graphs and representations",
        "A transit map has 12,000 stops, but a typical stop has only four neighbours. Should a route planner reserve space for every possible pair of stops or store just the actual connections?",
        [
            ("State the graph model", "A graph G = (V, E) has vertices for objects and edges for relationships. A directed edge u → v permits one direction. An undirected edge {u, v} connects both ways. A weight can represent time, cost or distance. State whether loops and parallel edges are allowed before designing storage."),
            ("Check the degrees", "In a simple undirected graph, degree counts incident edges and the degree sum is 2|E|. In a directed graph, each arc contributes one to an out-degree and one to an in-degree. A walk follows edges, a simple path repeats no vertex and a cycle returns to its starting vertex with no repeated interior vertices."),
            ("Adjacency matrix", "Entry A[u][v] records whether an edge joins u to v. The matrix of an undirected graph is symmetric. A matrix needs Θ(V²) space and answers an edge query in Θ(1) time. Enumerating one row takes Θ(V). Use a distinct absence marker if zero is a valid weight."),
            ("Adjacency list", "Store one collection of outgoing neighbours per vertex. Each undirected edge normally appears twice. Space is Θ(V + E), iterating over neighbours costs Θ(deg u) for a nonempty list, and testing an arbitrary edge can require scanning that entire list. A per-vertex offset into a contiguous neighbour array avoids one heap allocation per link."),
        ],
        """#include <stdbool.h>
#include <stddef.h>

enum { V = 5 };
// Zero-initialize the matrix before adding edges.
bool add_edge(bool a[V][V], size_t u, size_t v) {
    if (u >= V || v >= V || u == v) return false;
    a[u][v] = true;
    a[v][u] = true;
    return true;
}""",
        ("An undirected network of 12,000 stops has average degree 4. Estimate the cost of a byte matrix versus contiguous adjacency lists with 4-byte neighbour IDs and offsets.", [
            "The sum of degrees is 12,000 × 4 = 48,000. There are 24,000 edges and 48,000 stored neighbour IDs.",
            "The matrix takes 12,000² = 144,000,000 bytes if each entry uses one byte.",
            "Lists need 48,000 × 4 = 192,000 bytes for IDs. Store 12,001 offsets including the final end position, another 48,004 bytes.",
            "The list representation uses 240,004 bytes before overhead. It also visits only four neighbours per average stop, which suits route exploration.",
        ]),
        ("Build the four rows of an undirected adjacency matrix. Bits in each row follow the order A, B, C, D.", [
            (["A 0000", "B 0000", "C 0000", "D 0000"], [], "The diagonal starts at zero because this graph has no loops."),
            (["A 0100", "B 1000", "C 0000", "D 0000"], [0, 1], "Add AB. Set both A’s B bit and B’s A bit."),
            (["A 0110", "B 1000", "C 1000", "D 0000"], [0, 2], "Add AC. A now has degree two."),
            (["A 0110", "B 1001", "C 1000", "D 0100"], [1, 3], "Add BD. Row D now identifies B as its only neighbour."),
            (["A 0110", "B 1001", "C 1001", "D 0110"], [2, 3], "Add CD. Eight ones encode four undirected edges. Every row has degree two."),
        ]),
        [
            ("For arcs P → Q, Q → R and P → R, give each vertex’s in-degree and out-degree.", "P has (0, 2), Q has (1, 1) and R has (2, 0), listing in-degree first. Each column sums to three arcs."),
            ("An undirected simple graph has adjacency lists A → [B, C], B → [A], C → []. What is inconsistent?", "A lists C, but C omits A. Add A to C’s list or remove C from A’s list. The odd degree sum of three also signals an error."),
            ("A flight costs zero when a voucher is used. Why does a zero-filled cost matrix need a second convention?", "Zero could mean either a free flight or no flight. Keep a separate presence flag or use an absence sentinel outside the domain of valid costs."),
        ],
    ),
    # 48
    L(
        "Breadth-first search",
        "A message spreads one friendship link per minute. Who receives it first, and which chain of friends delivered it? A first-in, first-out queue answers both questions.",
        [
            ("Search in layers", "Breadth-first search (BFS) starts with distance zero at the source and every other vertex undiscovered. When a vertex is removed from the queue, discover each unseen neighbour at distance one greater. The queue contains vertices in nondecreasing distance order."),
            ("Mark on entry", "Set the distance and parent when enqueuing a vertex. Several vertices in one layer can share a neighbour. Early marking prevents duplicate entries and makes a queue with room for V vertices sufficient for one run."),
            ("Why the first route is shortest", "Every route with fewer edges would have to come through an earlier layer. All of that layer was processed before a later layer could discover the vertex. Follow parent pointers from target to source and reverse the sequence to obtain one shortest path. Equal-length choices depend on neighbour order."),
            ("Representation changes the cost", "An adjacency-list traversal takes O(V + E) time and O(V) extra space for the queue, parent and distance arrays. A matrix traversal may examine V rows of V entries. BFS minimizes edge count, which also minimizes total cost when every edge has the same nonnegative weight."),
        ],
        """// Pseudocode for an adjacency-list graph with valid vertex IDs
BFS(adj, s):
    for each vertex v:
        distance[v] = infinity
        parent[v] = NONE
    distance[s] = 0
    Q = queue containing s
    while Q is not empty:
        u = Q.dequeue()
        for v in adj[u]:
            if distance[v] == infinity:
                distance[v] = distance[u] + 1
                parent[v] = u
                Q.enqueue(v)
    return distance, parent""",
        ("From A, find a shortest path to F in the undirected graph AB, AC, BD, BE, CE, DF, EF. Inspect neighbours alphabetically.", [
            "A discovers B and C at distance 1. The queue is [B, C].",
            "B discovers D and E at distance 2. C sees that E already has a parent, so it adds nothing.",
            "D discovers F at distance 3. E cannot replace that first parent during an ordinary BFS.",
            "Trace F ← D ← B ← A. Reversing gives A → B → D → F. A → C → E → F has the same length.",
        ]),
        ("Watch the queue from front to back for AB, AC, BD, CD and DE. When is D marked?", [
            (["A · 0"], [0], "Enqueue source A at distance 0. Labels show vertex and distance."),
            (["B · 1", "C · 1"], [0, 1], "Remove A and enqueue B and C in alphabetical order."),
            (["C · 1", "D · 2"], [1], "Remove B. Discover D through B and immediately mark D at distance 2."),
            (["D · 2"], [0], "Remove C. Its neighbour D was already marked, so the queue still has only one D."),
            (["E · 3"], [0], "Remove D. Its unseen neighbour E is three hops from A."),
            (["empty"], [], "Remove E. All five reachable vertices have now been processed."),
        ]),
        [
            ("A graph has edges AB and CD. What distance does a BFS from A assign to D?", "D stays at infinity, or at the implementation’s unreachable sentinel. The queue empties after visiting A and B."),
            ("In the diamond AB, AC, BD, CD, what changes if C is enqueued before B?", "C discovers D first. D’s parent becomes C instead of B, while its distance from A remains two."),
            ("A direct route costs 9. Two connecting edges cost 2 each. Which route does BFS prefer and why?", "BFS prefers the one-edge route because it minimizes hops. Its cost 9 exceeds 4 for the two-edge route. Use a weighted shortest-path algorithm to minimize these fares."),
        ],
    ),
    # 49
    L(
        "Depth-first search and connected components",
        "A cable fault splits a campus network into islands. How many groups can still communicate internally? Explore one branch to its end, backtrack, then start again wherever a site remains unvisited.",
        [
            ("The active path", "Depth-first search (DFS) marks each vertex on entry and explores an unvisited neighbour recursively. Suspended calls remember which outgoing edge to try next. Returning from a call resumes the preceding vertex’s neighbour scan. Entry order and finishing order usually differ."),
            ("One root per component", "In an undirected graph, a connected component is a maximal set of mutually reachable vertices. Starting DFS at an unmarked root labels exactly that root’s component. Repeat the search from every remaining unmarked vertex, including isolates. The resulting trees form a DFS forest."),
            ("Cycles and direction", "In a simple undirected graph, the edge back to a vertex’s DFS parent is expected. A visited neighbour other than the parent signals a cycle. Directed graphs need a different test, such as an edge to an active ancestor. A reachability search from one vertex cannot generally identify a strongly connected component."),
            ("Space for recursion", "Each adjacency-list entry is scanned once over the whole forest. Time is Θ(V + E), with O(V) marks and at most V nested calls. On a long path use an explicit stack of vertex and next-neighbour pairs to avoid exhausting the C call stack while preserving the recursive order."),
        ],
        """// Pseudocode for a simple undirected graph
visit(u, label):
    component[u] = label
    for v in adj[u]:
        if component[v] == 0:
            visit(v, label)

components(adj):
    set all component entries to 0
    count = 0
    for u in vertices:
        if component[u] == 0:
            count = count + 1
            visit(u, count)
    return count, component""",
        ("Vertices A through G have undirected edges AB, AC, BD, CD and EF. Find entry order, finishing order and components using alphabetical choices.", [
            "Enter A, then B, then D. At D, B is already marked. Follow the edge to C, whose neighbours are both marked.",
            "Finish C, D, B and A. The first component is {A, B, C, D}. The edge from C to A closes a cycle.",
            "Start at E, visit F, then finish F and E. Start at isolated G and finish it immediately.",
            "The entry order is A, B, D, C, E, F, G. The finishing order is C, D, B, A, F, E, G. Three roots give three components.",
        ]),
        ("Watch the active DFS stack on the graph AB, AC, BD and EF. The top is on the right.", [
            (["A"], [0], "Start component 1 at A. Mark A before exploring an edge."),
            (["A", "B"], [1], "Follow AB. A’s scan pauses until the call at B returns."),
            (["A", "B", "D"], [2], "Follow BD. D has no unvisited neighbour."),
            (["A", "B"], [1], "Finish D. B resumes and also has no remaining child."),
            (["A", "C"], [1], "Finish B, return to A and follow AC. C joins component 1."),
            (["empty"], [], "Finish C and A. The stack is empty although E and F are still unseen."),
            (["E", "F"], [0, 1], "The outer loop starts component 2 at E and descends to F."),
            (["empty"], [], "Finish F and E. Every vertex now has a component label."),
        ]),
        [
            ("How many DFS roots does a graph of nine isolated vertices need?", "Nine. Each vertex is a maximal connected set by itself, so every visit returns immediately."),
            ("A DFS forest has 12 vertices and 3 roots. How many tree edges does it have?", "Every non-root vertex has one parent edge. There are 12 − 3 = 9 tree edges, regardless of how many extra graph edges exist."),
            ("Why does one DFS from A on A → B → C give a misleading strong-component count?", "A reaches all three in one search, but B cannot reach A and C cannot reach either predecessor. Each vertex is its own strongly connected component."),
        ],
    ),
    # 50
    L(
        "Minimum spanning trees with Kruskal",
        "To connect every building with fibre, each cable segment has a quoted price. Can we minimize the total price while keeping all buildings connected and avoiding redundant loops?",
        [
            ("A global objective", "A spanning tree of a connected undirected graph touches every vertex, is acyclic and has V − 1 edges. A minimum spanning tree (MST) minimizes their combined weight. Path length from a chosen source is a separate objective. Negative costs are allowed for this optimization."),
            ("Choose the lightest safe edge", "Kruskal’s algorithm starts with isolated vertices and sorts edges from lightest to heaviest. Accept an edge joining different current components. Reject an edge inside a component because a path between its endpoints already exists. Equal costs can give multiple valid answers."),
            ("Find and union", "A disjoint-set structure represents each component by a root. Compare find(u) and find(v) to test connectivity. Union by rank or size attaches one root to the other, and path compression shortens later searches. Keep the accepted graph edges separately from the disjoint-set parent links."),
            ("Proof and cost", "For an accepted edge, take the cut separating one endpoint’s current component from all other vertices. A lighter crossing edge would already have been accepted. The lightest crossing edge can replace an equal or heavier crossing edge in an optimal completion. Sorting dominates the usual O(E log E + V) implementation. A disconnected graph yields a minimum spanning forest."),
        ],
        """// Pseudocode. Each undirected edge occurs once.
Kruskal(vertices, edges):
    for v in vertices:
        make_set(v)
    chosen = []
    for (u, v, w) in edges sorted by increasing w:
        if find(u) != find(v):
            chosen.append((u, v, w))
            union(u, v)
            if length(chosen) == length(vertices) - 1:
                break
    return chosen""",
        ("Find the minimum cable cost for AB = 4, AC = 2, BC = 1, BD = 5, CD = 8, CE = 10 and DE = 2.", [
            "Sort the edges by weight. BC comes first, followed by AC and DE in either order.",
            "Accept all three. They give components {A, B, C} and {D, E}, at cost 1 + 2 + 2 = 5.",
            "Skip AB because A and B are already connected through C. Accept BD, the lightest remaining edge joining the two components.",
            "There are four accepted edges for five vertices. Stop with total cost 10. The heavier CD and CE cannot improve this connected tree.",
        ]),
        ("Read the component label under each vertex as Kruskal scans AB = 1, BC = 2, AC = 3, CD = 4, BD = 6.", [
            (["A · A", "B · B", "C · C", "D · D"], [], "Start with four disjoint sets. Each vertex represents itself."),
            (["A · A", "B · A", "C · C", "D · D"], [0, 1], "Accept AB for 1. A and B now share label A."),
            (["A · A", "B · A", "C · A", "D · D"], [1, 2], "Accept BC for 2. C joins the same component. Running cost is 3."),
            (["A · A", "B · A", "C · A", "D · D"], [0, 2], "Reject AC even though it is cheaper than CD. It would close the A–B–C triangle."),
            (["A · A", "B · A", "C · A", "D · A"], [2, 3], "Accept CD for 4. All labels match and the three tree edges cost 7."),
        ]),
        [
            ("What does Kruskal return for A, B, C, D with only AB = 3 and CD = 2?", "It accepts CD and AB. There are two components and two edges, so the result is a minimum spanning forest of cost 5. No spanning tree exists."),
            ("A square has four sides of weight 1 and diagonals of weight 4. How many MSTs exist?", "Choose any three sides to get cost 3. Each of the four sides can be the omitted one, giving four MSTs. A diagonal would raise the cost."),
            ("If every edge weight rises by 6 in a connected nine-vertex graph, what happens to the MST?", "Every spanning tree contains eight edges, so all tree costs rise by 48. The set of minimizing trees is unchanged."),
        ],
    ),
    # 51
    L(
        "Prim’s algorithm and cut choices",
        "A construction crew can extend fibre only from buildings already connected to its base. Which next building should it connect? Prim’s algorithm grows one tree and compares every edge crossing its current boundary.",
        [
            ("A key for each outside vertex", "For an outside vertex v, key[v] is the weight of the cheapest single edge from the current tree to v. Store its inside endpoint as parent[v]. Initialize the root’s key to zero, every other key to infinity and every parent to absent."),
            ("Grow across the cut", "Select the outside vertex with the smallest finite key. Accept the edge to its parent, then examine edges from the new vertex to remaining outside vertices. A cheaper edge replaces both key and parent. The selected edge is lightest across the cut between the tree and its complement."),
            ("Exchange argument", "Suppose an optimal tree containing all earlier choices omits the chosen edge. Adding that edge creates a cycle. The cycle crosses the same cut again, so remove another crossing edge of at least the chosen weight. This preserves connectivity and optimality without disturbing any earlier choice."),
            ("Pick a representation", "Scanning a key array and one matrix row per iteration takes Θ(V²) time and O(V) extra space. With adjacency lists and an indexed binary min-heap, a connected graph takes O((V + E) log V). An infinite minimum means the remaining vertices are disconnected from this root. Restart to build a forest."),
        ],
        """// Pseudocode for a weighted, undirected graph
Prim(start):
    key[*] = infinity
    parent[*] = NONE
    key[start] = 0
    Q = all vertices ordered by key
    while Q is not empty:
        u = extract_min(Q)
        if key[u] == infinity: return DISCONNECTED
        if parent[u] != NONE: emit(parent[u], u)
        for (v, w) in adj[u]:
            if v in Q and w < key[v]:
                parent[v] = u
                key[v] = w
                decrease_key(Q, v, w)""",
        ("Start at A on AB = 4, AC = 2, BC = 1, BD = 5, CD = 8, CE = 10 and DE = 2. Which candidate edges change before acceptance?", [
            "A offers AB at 4 and AC at 2. Accept AC. C lowers B’s key to 1 and offers CD at 8 and CE at 10.",
            "Accept CB at 1. B improves D’s candidate from CD at 8 to BD at 5.",
            "Accept BD at 5. D improves E’s candidate from CE at 10 to DE at 2.",
            "Accept DE. All five vertices are connected for 2 + 1 + 5 + 2 = 10, matching Kruskal’s total on the same graph.",
        ]),
        ("Follow Prim’s keys for AB = 6, AC = 3, BC = 2, BD = 1 and CD = 5. A tick marks a vertex inside the tree.", [
            (["A 0", "B ∞", "C ∞", "D ∞"], [0], "Only A can enter first. There are no accepted edges yet."),
            (["A ✓", "B 6", "C 3", "D ∞"], [1, 2], "A offers direct edges to B and C. BD cannot be selected because both endpoints are still outside."),
            (["A ✓", "B 2", "C ✓", "D 5"], [1, 2, 3], "Accept AC at 3. C offers cheaper access to B and the first candidate for D."),
            (["A ✓", "B ✓", "C ✓", "D 1"], [1, 3], "Accept CB at 2. B now offers BD at 1, replacing CD at 5."),
            (["A ✓", "B ✓", "C ✓", "D ✓"], [3], "Accept BD at 1. The final cost is 6. Accepted weights can decrease as the cut changes."),
        ]),
        [
            ("An outside vertex has key 7. A newly accepted vertex has an edge of weight 5 to it. Which two fields change?", "Replace its key with 5 and its parent with the newly accepted vertex. A heap implementation must also update its queue priority."),
            ("In a triangle AB = 3, AC = 4, BC = 2, does Prim from A minimize the route from A to C?", "Prim chooses AB and BC for total tree cost 5. Its A–B–C route costs 5, but direct AC costs 4. Tree cost and source distance have different objectives."),
            ("A cut is crossed only by edges of weights 2, 5 and 7. Must the edge of weight 2 appear in every MST?", "Yes. Adding it to any tree that omits it creates a cycle with another crossing edge of weight at least 5. Replacing that edge reduces the total, contradicting minimality."),
        ],
    ),
    # 52
    L(
        "Shortest paths with Dijkstra",
        "A delivery route with three short roads can beat a single long road. Starting at the depot, how do we certify the cheapest travel time to each location while keeping enough information to reconstruct the routes?",
        [
            ("Tentative distances", "Give the source distance zero and every other vertex infinity. A finite label is the length of a route already found, so it is an upper bound on the true shortest distance. Relaxing u → v with weight w replaces d[v] and its parent if d[u] + w improves that bound."),
            ("Settle the minimum", "With nonnegative edge weights, the unsettled vertex with minimum tentative distance is safe to finalize. On any competing route, the first unsettled vertex already has a label no larger than that route’s prefix through settled vertices. The remaining edges cannot lower its length."),
            ("Read the result", "Reconstruct a route by following parents from the destination to the source and reversing the sequence. A vertex still at infinity is unreachable. For a single destination, stop when it is extracted with its current minimum distance. Stopping when it is first discovered can return an expensive route."),
            ("Implementation limits", "A matrix and linear minimum scan take O(V²) time. An indexed binary heap with adjacency lists takes O((V + E) log V). In C, avoid adding to an infinity sentinel and check that the sum fits the chosen integer type. Use Bellman–Ford when negative edges are possible and check for reachable negative cycles."),
        ],
        """// Pseudocode. All weights are nonnegative.
Dijkstra(s):
    d[*] = infinity
    parent[*] = NONE
    d[s] = 0
    Q = min_heap containing (0, s)
    while Q is not empty:
        (cost, u) = Q.pop_min()
        if cost != d[u]: continue   // stale entry
        for (v, w) in adj[u]:
            candidate = checked_add(cost, w)
            if candidate < d[v]:
                d[v] = candidate
                parent[v] = u
                Q.push((candidate, v))
    return d, parent""",
        ("Find a shortest route from S to T using directed roads S→A 7, S→B 2, B→A 1, B→T 8, A→T 3.", [
            "Settle S. Its outgoing roads give d[A] = 7 and d[B] = 2. T is still unreachable by a known route.",
            "Settle B at 2. Improve A to 2 + 1 = 3 and discover T at 2 + 8 = 10.",
            "Settle A at 3. The edge A → T improves T to 3 + 3 = 6. Its parent changes from B to A.",
            "Settle T at 6. The reverse parent chain gives S → B → A → T. A heap entry for A at 7 would now be stale.",
        ]),
        ("Track distances on the directed graph AB = 5, AC = 1, CB = 2, CD = 7 and BD = 1.", [
            (["A 0", "B ∞", "C ∞", "D ∞"], [0], "Only the source has a known route. Start from A."),
            (["A 0✓", "B 5", "C 1", "D ∞"], [1, 2], "Settle A. Its direct edges offer B at 5 and C at 1."),
            (["A 0✓", "B 3", "C 1✓", "D 8"], [1, 2, 3], "Settle C. Reaching B through C costs 1 + 2 = 3. The route to D through C costs 8."),
            (["A 0✓", "B 3✓", "C 1✓", "D 4"], [1, 3], "Settle B. Improve D to 3 + 1 = 4 and record B as its parent."),
            (["A 0✓", "B 3✓", "C 1✓", "D 4✓"], [3], "Settle D. The route A → C → B → D costs 4."),
        ]),
        [
            ("If d[u] = 6, d[v] = 11 and w(u, v) = 4, what does relaxation do?", "The candidate is 6 + 4 = 10. Reduce d[v] from 11 to 10 and record u as its predecessor."),
            ("Give a counterexample to early settlement when a negative edge exists.", "Use directed arcs S→A 2, S→B 5 and B→A −6. A would be settled at 2 before exploring B, yet the route through B costs −1. The nonnegative-edge proof no longer applies."),
            ("A lazy heap contains entries (9, X) and (4, X) with d[X] = 4. Which entry expands X? What space can this approach use?", "The entry at 4 expands X. The entry at 9 fails the current-distance test and is skipped. Each successful relaxation can add an entry, so the heap can hold O(E + 1) entries instead of one per vertex."),
        ],
    ),
    # 53
    L(
        "Stability, space and external sorting",
        "A registrar receives a 40 GB file of applications in submission order. The report must group students by programme while preserving arrival order inside each group. Only 1 GB of working memory is available.",
        [
            ("Compare the chosen key", "A record can hold an ID, a programme and a timestamp. The sorting key decides which fields affect order. A comparison must be consistent, including how it handles ties. In C, comparing integers with (a > b) − (a < b) avoids overflow from a − b."),
            ("Keep ties in order", "A stable sort preserves the input order of records whose keys compare equal. Label equal keys with arrival tags such as 3a and 3b to test stability. For a report ordered by department and then by name, a stable sort by name followed by a stable sort by department preserves the secondary order."),
            ("Count extra storage", "An in-place array sort typically uses O(1) auxiliary element storage. Report the recursion stack separately, since even a partition routine that rearranges its input in place may sit inside deep recursion. Stability and memory usage are independent properties."),
            ("Sort beyond memory", "Internal sorting keeps the working data in RAM. External merge sorting reads chunks that fit, sorts them into runs on disk, then repeatedly merges groups of runs. A k-way merge buffers k inputs and an output. Choose k to respect memory and file limits. Preserving original run order on ties makes stable merging possible."),
        ],
        """// Pseudocode for merging two consecutive sorted runs
while left.has_record() and right.has_record():
    if left.peek().key <= right.peek().key:
        output.write(left.take())
    else:
        output.write(right.take())
while left.has_record():
    output.write(left.take())
while right.has_record():
    output.write(right.take())""",
        ("Assume 40 GB of input, an effective 1 GB run size and a merge fan-in of 5. Estimate the number of full-file passes and data transferred.", [
            "Read and sort 40 chunks of 1 GB each. Writing them produces 40 sorted runs and completes one full read/write pass.",
            "Merge up to five runs at once. The first merge pass leaves 8 runs and the second leaves ⌈8/5⌉ = 2.",
            "The third merge pass combines the last two runs. Including run generation gives four full read/write passes.",
            "Each pass reads and writes 40 GB, for about 4 × 80 = 320 GB transferred. This estimate ignores metadata and assumes all runs are rewritten in each pass.",
        ]),
        ("Merge the sorted runs [2a, 4a, 4b] and [1b, 4c]. What rule keeps the three equal keys in arrival order?", [
            (["2a", "4a", "4b", "1b", "4c"], [0, 3], "The left run came first in the original file. Compare its first key 2 with the right run’s 1."),
            (["1b"], [0], "Emit 1b. The remaining front records are 2a and 4c."),
            (["1b", "2a"], [1], "Emit 2a. Now both front keys are 4."),
            (["1b", "2a", "4a"], [2], "Break the tie in favour of the earlier run. Record 4a precedes 4c."),
            (["1b", "2a", "4a", "4b"], [3], "The next tie also goes left. The first run is exhausted."),
            (["1b", "2a", "4a", "4b", "4c"], [2, 3, 4], "Append the last record. Equal keys retain their original order a, b, c."),
        ]),
        [
            ("Input is [2a, 1b, 2c]. Is [1b, 2c, 2a] sorted by number? Is it stable for this input?", "It is sorted because 1 ≤ 2 ≤ 2. It violates stability because 2c has overtaken 2a."),
            ("Five input buffers and one output buffer each require 8 MiB. Can this merge run with 40 MiB free?", "It needs 6 × 8 = 48 MiB before bookkeeping. With 40 MiB and fixed buffer sizes, at most four inputs and one output fit, even before other overhead."),
            ("A file produces 81 runs and the machine merges three runs at a time. How many merge passes are needed?", "The sequence is 81 → 27 → 9 → 3 → 1. Four merge passes follow initial run generation."),
        ],
    ),
    # 54
    L(
        "Bubble sort",
        "A scoreboard updates one neighbouring pair at a time. If a full left-to-right sweep fixes every adjacent inversion it encounters, where must the largest unsorted score end up?",
        [
            ("One pass", "Compare adjacent values and swap when the left value is greater. After comparing positions j − 1 and j, position j holds a largest value from the prefix scanned so far. At the end of the pass the largest remaining value reaches its final position."),
            ("A shrinking boundary", "Exclude the sorted suffix from future sweeps. After k passes the k largest values occupy the last k positions in sorted order. If an entire sweep makes no swaps, every adjacent pair in the active range is ordered and the algorithm may stop."),
            ("Work and stability", "Swapping adjacent inverted pairs removes exactly one inversion per swap. Strict comparison keeps equal keys in their original order. The early-exit version takes Θ(n) time on sorted data, Θ(n²) average time on random permutations and Θ(n²) in the worst case, using O(1) auxiliary space."),
            ("Protect the endpoints", "The C loop compares a[j − 1] with a[j] for 1 ≤ j < end. Starting end at n and testing end > 1 handles empty and one-element arrays without forming n − 1 when n is zero. Supply a writable array of at least n elements."),
        ],
        """#include <stdbool.h>
#include <stddef.h>

void bubble(int a[], size_t n) {
    for (size_t end = n; end > 1; --end) {
        bool changed = false;
        for (size_t j = 1; j < end; ++j) {
            if (a[j - 1] > a[j]) {
                int t = a[j - 1];
                a[j - 1] = a[j];
                a[j] = t;
                changed = true;
            }
        }
        if (!changed) break;
    }
}""",
        ("Count comparisons and swaps on [3, 1, 4, 2] using the early-exit version.", [
            "The first sweep swaps 3 with 1, leaves 3 and 4 alone, then swaps 4 with 2. The result is [1, 3, 2, 4], after three comparisons and two swaps.",
            "The second sweep ignores 4. Compare 1 with 3, then swap 3 with 2. The array is [1, 2, 3, 4].",
            "One remaining comparison checks 1 against 2 and makes no swap. The algorithm stops.",
            "The totals are 3 + 2 + 1 = 6 comparisons and 3 swaps. The original inversions were (3, 1), (3, 2) and (4, 2).",
        ]),
        ("Trace the active pair in [4, 2, 3, 1]. Each highlighted pair shows the result of that comparison.", [
            (["4", "2", "3", "1"], [], "Start with four active positions."),
            (["2", "4", "3", "1"], [0, 1], "4 exceeds 2. Swap them and carry the larger value to the right."),
            (["2", "3", "4", "1"], [1, 2], "4 exceeds 3. Swap again."),
            (["2", "3", "1", "4"], [2, 3], "4 passes 1 and reaches its final position. Exclude it from the next sweep."),
            (["2", "3", "1", "4"], [0, 1], "2 and 3 are already ordered. Keep both in place."),
            (["2", "1", "3", "4"], [1, 2], "Swap 3 and 1. The final two positions are now fixed."),
            (["1", "2", "3", "4"], [0, 1], "The last comparison swaps 2 with 1. All six comparisons are complete."),
        ]),
        [
            ("How many comparisons and swaps occur on [1, 2, 3, 4, 5]?", "The first sweep makes four comparisons and zero swaps. The changed flag remains false, so the algorithm stops."),
            ("Why does replacing > with ≥ harm stability?", "Two equal neighbours 2a and 2b would swap. For the two-element input [2a, 2b], the output would already violate their arrival order."),
            ("How many swaps does a decreasing array of six distinct keys need?", "Every pair is inverted. There are 6 × 5 / 2 = 15 pairs, and each adjacent swap removes exactly one inversion. The sort needs 15 swaps."),
        ],
    ),
    # 55
    L(
        "Selection sort",
        "A device can compare records cheaply, but rewriting a record is expensive. Can we put one item in its final position per pass with at most one exchange?",
        [
            ("Find an extreme", "At position i, search the entire suffix from i to n − 1 for a minimum. Remember its index and perform one swap only after the search ends. Swapping every time a smaller candidate appears loses the low-write advantage."),
            ("Prefix invariant", "Before pass i, positions 0 through i − 1 contain the i smallest keys in order. Every value in the suffix is at least as large as those keys. Placing the suffix minimum at i extends the invariant by one. The final leftover key then belongs at the end."),
            ("Predictable comparisons", "There are n − 1 comparisons on the first pass, then n − 2 and so on. This totals n(n − 1)/2, even on ordered input. Best, average and worst times are Θ(n²). There are at most n − 1 swaps and O(1) auxiliary space."),
            ("Ties can cross", "Choosing the first minimum does not guarantee stability. A long swap can carry the displaced record across another equal key. Stable selection is possible by removing the minimum and shifting the intervening records right, at the cost of more writes."),
        ],
        """#include <stddef.h>

void selection(int a[], size_t n) {
    for (size_t i = 0; i + 1 < n; ++i) {
        size_t least = i;
        for (size_t j = i + 1; j < n; ++j)
            if (a[j] < a[least]) least = j;
        if (least != i) {
            int t = a[i];
            a[i] = a[least];
            a[least] = t;
        }
    }
}""",
        ("Sort [7, 2, 5, 1] and count writes into the array. Skip exchanges of a position with itself.", [
            "The first minimum is 1. Swap indices 0 and 3 to obtain [1, 2, 5, 7]. Two array positions are written.",
            "The second minimum is 2, already at index 1. The third minimum is 5, already at index 2.",
            "The sorted result required a single exchange and two array writes. Assigning a local temporary does not write to the array.",
            "The suffix scans still performed 3 + 2 + 1 = 6 comparisons.",
        ]),
        ("Which equal 4 comes first after sorting [4a, 4b, 2, 3] by the numeric key?", [
            (["4a", "4b", "2", "3"], [0], "The first suffix starts at index 0. Its initial candidate is 4a."),
            (["4a", "4b", "2", "3"], [2], "The first minimum is 2 at index 2. The equal 4b did not replace 4a as a candidate."),
            (["2", "4b", "4a", "3"], [0, 2], "Exchange 2 with 4a. The displaced 4a now follows 4b."),
            (["2", "4b", "4a", "3"], [3], "The suffix minimum is now 3 at index 3."),
            (["2", "3", "4a", "4b"], [1, 3], "Swap 3 and 4b. This particular second swap restores the original order of the two 4s."),
            (["2", "3", "4a", "4b"], [2, 3], "Both remaining keys are 4. The final order happens to be stable here. Try the three-key counterexample in practice."),
        ]),
        [
            ("Sort [2a, 2b, 1] by numeric key. What happens to the equal records?", "The minimum 1 swaps with 2a, producing [1, 2b, 2a]. The last comparison does not swap equal records. This single counterexample proves ordinary selection sort is unstable."),
            ("For n = 20, how many comparisons and at most how many array writes are needed?", "There are 20 × 19 / 2 = 190 comparisons. At most 19 swaps write two array positions each, so there are at most 38 array writes."),
            ("How would you make the first pass stable on [5a, 5b, 3, 4]?", "Save 3, shift 5b and then 5a one place right, and write 3 at index 0. The result [3, 5a, 5b, 4] preserves the equal keys but writes three positions instead of two."),
        ],
    ),
    # 56
    L(
        "Insertion sort",
        "A nearly sorted appointment list receives a few misplaced entries. Insertion sort moves each entry left only as far as required. Why does this make the number of inversions a useful performance measure?",
        [
            ("Maintain an ordered prefix", "At the start of pass i the prefix a[0..i) is sorted and contains the original first i records. Save a[i] as the key. Move larger prefix entries right until the gap reaches the start or follows a value no greater than the key."),
            ("Use a moving gap", "The saved key prevents an overwrite from losing information. The index j marks the gap. In C, test j > 0 before reading a[j − 1] so short-circuit evaluation protects the left boundary even when j is unsigned."),
            ("Adapt to the input", "Each shift crosses one inverted pair. For I inversions, the running time is Θ(n + I). Sorted input takes Θ(n), while reverse distinct keys and random permutations give quadratic worst and average times respectively. Auxiliary storage is O(1)."),
            ("Keep equal arrivals together", "Shift only keys strictly greater than the saved key. Equal keys remain to its left, preserving stability. A binary search can find the insertion point with fewer comparisons, but a contiguous array may still require a linear shift for that insertion."),
        ],
        """#include <stddef.h>

void insertion(int a[], size_t n) {
    for (size_t i = 1; i < n; ++i) {
        int key = a[i];
        size_t j = i;
        while (j > 0 && a[j - 1] > key) {
            a[j] = a[j - 1];
            --j;
        }
        a[j] = key;
    }
}""",
        ("Insert each successive key of [2, 5, 3, 4, 1] into its ordered prefix. Count the shifts.", [
            "5 follows 2 without a shift. For 3, move 5 right once, leaving [2, 3, 5, 4, 1].",
            "For 4, move 5 one place right again. The ordered prefix becomes [2, 3, 4, 5].",
            "For 1, shift 5, 4, 3 and 2. Insert 1 at index 0.",
            "The six shifts match the initial inversion count. Writes that place a saved key into its gap are additional array assignments.",
        ]),
        ("Insert 3b into the sorted prefix [1, 3a, 5, 7]. The box □ is the current gap.", [
            (["1", "3a", "5", "7", "3b"], [4], "Save the final key 3b in a temporary variable."),
            (["1", "3a", "5", "7", "□"], [3, 4], "The logical gap starts at index 4. Compare the previous key 7 with 3."),
            (["1", "3a", "5", "□", "7"], [3, 4], "Shift 7 one position to the right. The gap moves to index 3."),
            (["1", "3a", "□", "5", "7"], [2, 3], "Shift 5 right. The next comparison is against 3a."),
            (["1", "3a", "3b", "5", "7"], [1, 2], "Equal keys do not shift. Place 3b immediately after 3a, preserving their arrival order."),
        ]),
        [
            ("How many shifts occur for [1, 2, 4, 3, 5]?", "Only 4 must move to make room for 3. The array has one inversion and the algorithm performs one shift."),
            ("What can go wrong if the while condition tests a[j − 1] > key before j > 0?", "At j = 0 the subtraction on an unsigned index wraps to a large value. Reading that array position is out of bounds. Test the index first."),
            ("To keep binary insertion stable, should a new key 6 enter before or after the existing 6s? What cost remains?", "Choose the first position strictly greater than 6, after all equal keys. A logarithmic search finds the position but the suffix may still need Θ(n) moves."),
        ],
    ),
    # 57
    L(
        "Recursive merge sort",
        "Two teams each submit a sorted list of scores. Picking the smaller front record repeatedly merges them in one pass. Can the same idea sort a completely unsorted list?",
        [
            ("Split by position", "Use the half-open interval [lo, hi). A range of length zero or one is already sorted. Otherwise mid = lo + (hi − lo)/2 gives two smaller, disjoint ranges that cover every element, including when the length is odd."),
            ("Merge by value", "After the recursive calls, the smallest unconsumed value in each half is its first remaining element. Copy the smaller front into the next free output position and advance only that half. When one side runs out, append the other side’s remaining values."),
            ("Proof and stability", "At each merge step the output prefix contains the smallest elements seen so far in sorted order. Choosing the left half on equal keys preserves order across the split. Induction on range length now proves that the entire procedure is stable and correct."),
            ("Costs and ownership", "There are Θ(log n) levels, each doing Θ(n) total work for the standard implementation. Best, average and worst times are Θ(n log n). Reuse a separate n-element buffer and allow O(log n) call frames. In C, validate allocation size and success before calling the function, then free the buffer once."),
        ],
        """#include <stddef.h>

// Call with (a, tmp, 0, n). tmp and a are disjoint.
void mergesort(int a[], int tmp[], size_t lo, size_t hi) {
    if (hi - lo < 2) return;
    size_t mid = lo + (hi - lo) / 2;
    mergesort(a, tmp, lo, mid);
    mergesort(a, tmp, mid, hi);
    size_t i = lo, j = mid, k = lo;
    while (i < mid && j < hi) {
        if (a[i] <= a[j]) tmp[k++] = a[i++];
        else tmp[k++] = a[j++];
    }
    while (i < mid) tmp[k++] = a[i++];
    while (j < hi) tmp[k++] = a[j++];
    for (k = lo; k < hi; ++k) a[k] = tmp[k];
}""",
        ("Trace merge sort on [6, 2, 5, 1, 4]. Count the key comparisons in the final merge.", [
            "Split [0, 5) at index 2 into [6, 2] and [5, 1, 4]. The first two elements sort to [2, 6].",
            "Split the right range into [5] and [1, 4]. Merging their sorted forms gives [1, 4, 5].",
            "Compare 2 with 1, then 2 with 4, then 6 with 4, then 6 with 5. The chosen values are 1, 2, 4 and 5.",
            "The right half is exhausted. Copy 6 without another key comparison. The final merge used four comparisons.",
        ]),
        ("Follow the recursive returns for [4a, 1, 4b, 2]. Which equal key leaves its half first?", [
            (["4a", "1", "4b", "2"], [0, 1], "Split at index 2. Descend into the left pair and reach two one-element ranges."),
            (["1", "4a", "4b", "2"], [0, 1], "Merge the left pair by choosing 1 before 4a."),
            (["1", "4a", "2", "4b"], [2, 3], "Return from the right pair with 2 before 4b. The two halves are now sorted."),
            (["1", "·", "·", "·"], [0], "Begin the final merge into temporary storage. Choose 1 from the left."),
            (["1", "2", "·", "·"], [1], "Choose 2 from the right because it is smaller than 4a."),
            (["1", "2", "4a", "·"], [2], "The numeric keys tie. Choose 4a from the earlier half."),
            (["1", "2", "4a", "4b"], [3], "Append 4b and copy the output back. The two tagged keys retain their order."),
        ]),
        [
            ("Where does the interval [3, 10) split?", "Its length is 7, so mid = 3 + ⌊7/2⌋ = 6. The children are [3, 6) and [6, 10), of lengths three and four."),
            ("What is the maximum number of key comparisons to merge nonempty sorted runs of lengths 4 and 7?", "At most 4 + 7 − 1 = 10. After ten elements have been chosen, the only remaining element can be copied without a comparison."),
            ("A student merges using < instead of ≤ for the left choice. Is the output sorted and stable?", "It remains sorted. A tie now takes the right element first. On two halves [5a] and [5b], the output [5b, 5a] proves that stability is lost."),
        ],
    ),
    # 58
    L(
        "Quicksort and partitioning",
        "A file of readings must be sorted with very little spare array space. Choose one reading as a pivot, divide the others by their relation to it, then sort the two smaller problems independently.",
        [
            ("Partition invariant", "With a final-element pivot, scan from left to right. Before processing index j, the region [lo, i) is below the pivot, [i, j) is at least the pivot, and [j, hi − 1) is unknown. A smaller value swaps into position i and extends the first region."),
            ("Shrink both recursive calls", "Place the pivot at i after the scan. Everything before i is smaller, and everything after it is greater or equal. Sort [lo, i) and [i + 1, hi), excluding the pivot from both. The base case must precede any access to hi − 1."),
            ("Pivot choice and duplicate keys", "Balanced partitions give Θ(n log n) work. For distinct keys in random order, the expected time is Θ(n log n). A fixed final pivot on sorted input yields Θ(n²) time. Randomizing the pivot helps on ordered distinct keys. A three-way partition separates equal keys to avoid repeated work on duplicates."),
            ("Space and stability", "The partition itself uses constant auxiliary space, but two recursive calls can build a stack of depth n. The C version recurses on the smaller side and loops over the larger one, limiting stack depth to O(log n) even for poor pivots. Long exchanges make this implementation unstable."),
        ],
        """#include <stddef.h>

static void exchange(int *a, int *b) {
    int t = *a; *a = *b; *b = t;
}

// Sort the range [lo, hi), initially [0, n).
void quick(int a[], size_t lo, size_t hi) {
    while (hi - lo > 1) {
        int pivot = a[hi - 1];
        size_t i = lo;
        for (size_t j = lo; j < hi - 1; ++j) {
            if (a[j] < pivot) {
                exchange(&a[i], &a[j]);
                ++i;
            }
        }
        exchange(&a[i], &a[hi - 1]);
        if (i - lo < hi - i - 1) {
            quick(a, lo, i);
            lo = i + 1;
        } else {
            quick(a, i + 1, hi);
            hi = i;
        }
    }
}""",
        ("Partition [7, 2, 5, 1, 4] around the last key 4. Which parts still need sorting?", [
            "Start i at 0. Leave 7 on the large side. When 2 arrives, exchange it with 7 and advance i to 1. The array is [2, 7, 5, 1, 4].",
            "Leave 5 on the large side. Exchange 1 with the value at i, giving [2, 1, 5, 7, 4]. Now i = 2.",
            "Exchange the pivot with 5. The array is [2, 1, 4, 7, 5], with 4 fixed at index 2.",
            "Sort [2, 1] and [7, 5] independently. The completed order is [1, 2, 4, 5, 7].",
        ]),
        ("Trace a partition of [6, 2, 7, 3, 5] around pivot 5. Highlighted cells show inspected or exchanged positions.", [
            (["6", "2", "7", "3", "5"], [4], "Hold the pivot at the right end. The smaller region starts empty."),
            (["6", "2", "7", "3", "5"], [0], "6 is at least 5. Keep the boundary i at 0."),
            (["2", "6", "7", "3", "5"], [0, 1], "Exchange 2 into the smaller region. Its next free position is now 1."),
            (["2", "6", "7", "3", "5"], [2], "7 stays in the larger region. The smaller region still contains only 2."),
            (["2", "3", "7", "6", "5"], [1, 3], "3 belongs on the left. Swap it with 6 and advance i to 2."),
            (["2", "3", "5", "6", "7"], [2, 4], "Place the pivot at index 2. Each side happens to be ordered here, though partitioning alone guarantees only the split."),
        ]),
        [
            ("What is the pivot index after partitioning [3, 3, 3, 3] with this strict comparison?", "No entry is smaller than 3, so i stays at 0. The pivot is placed at index 0, leaving three equal keys on the right."),
            ("How many partition comparisons does the last-pivot method make on [1, 2, 3, 4, 5]?", "Each pivot is the maximum. The subproblem sizes are 5, 4, 3 and 2, so the scans use 4 + 3 + 2 + 1 = 10 comparisons."),
            ("Why can the C version still take quadratic time with a logarithmic stack bound?", "The smaller recursive side is at most half the current range, bounding nested frames. The loop may still process a larger side of size n − 1 at each step. Repeated scans then sum to Θ(n²)."),
        ],
    ),
    # 59
    L(
        "Linear and recursive binary search",
        "A student wants to find one roll number in a fresh attendance list. The registrar later runs thousands of queries against a sorted snapshot. Which search strategy fits each workload?",
        [
            ("Linear search", "Compare each element in order and return on the first match. This works with unsorted data and sequential storage. A first-position match takes one check. A miss takes n checks. For a uniformly located single match the mean is (n + 1)/2."),
            ("Binary search invariant", "Use a sorted array and a half-open interval [lo, hi) containing every remaining candidate. If a[mid] is smaller than the target, discard through mid. If it is larger, discard mid and everything to its right. An empty interval proves absence."),
            ("Halve safely", "Compute mid as lo + (hi − lo)/2 for 0 ≤ lo ≤ hi ≤ n. This avoids overflow in lo + hi. Exclude the tested midpoint from both recursive branches so the interval strictly shrinks. A first midpoint hit is Θ(1). Worst-case time and recursive stack space are O(log n)."),
            ("Account for preparation", "Binary search needs efficient indexed access and sorted input. A linked list cannot normally reach its midpoint in constant time. Sorting an unsorted array for just one query can cost more than a scan. Across many searches on unchanged data, preparation may pay for itself."),
        ],
        """#include <stdbool.h>
#include <stddef.h>

bool linear(const int a[], size_t n, int key) {
    for (size_t i = 0; i < n; ++i)
        if (a[i] == key) return true;
    return false;
}

// Sorted input, initially [0, n).
bool binary(const int a[], size_t lo, size_t hi, int key) {
    if (lo == hi) return false;
    size_t mid = lo + (hi - lo) / 2;
    if (a[mid] == key) return true;
    if (a[mid] < key)
        return binary(a, mid + 1, hi, key);
    return binary(a, lo, mid, key);
}""",
        ("Search for 19 in [3, 8, 12, 15, 19, 23, 27, 31]. Compare the number of array positions inspected by each method.", [
            "Linear search inspects 3, 8, 12, 15 and 19 before succeeding at index 4. That is five positions.",
            "Binary search begins at [0, 8). Its midpoint is 0 + ⌊8/2⌋ = 4. The first probe finds 19.",
            "The same midpoint rule gives a different outcome for target 3. Probe indices 4, 2, 1 and 0. A scan would find 3 immediately.",
            "Compare guaranteed worst-case costs across the workload. A favourable first query alone cannot predict the next one.",
        ]),
        ("Prove that 18 is absent from [2, 5, 9, 14, 17, 21, 25] by shrinking the candidate range.", [
            (["2", "5", "9", "14", "17", "21", "25"], [0, 1, 2, 3, 4, 5, 6], "Begin with [0, 7). Every position is a candidate."),
            (["2", "5", "9", "14", "17", "21", "25"], [3], "Probe index 3. Since 14 < 18, keep only [4, 7)."),
            (["·", "·", "·", "·", "17", "21", "25"], [5], "Probe index 5. Since 21 > 18, keep [4, 5)."),
            (["·", "·", "·", "·", "17", "·", "·"], [4], "Probe index 4. Since 17 < 18, advance lo to 5."),
            (["·", "·", "·", "·", "·", "·", "·"], [], "The interval [5, 5) is empty. No array access is needed in this final call."),
        ]),
        [
            ("How does binary search handle an empty array?", "The initial call has lo = hi = 0. The base case reports a miss before accessing any element."),
            ("What can go wrong when the right branch uses [mid, hi) for a larger target?", "For a one-element interval [0, 1), mid is 0. A larger target would recurse on the unchanged interval indefinitely. Use [mid + 1, hi)."),
            ("How can a binary search find the first occurrence of 5 in [1, 5, 5, 5, 8]?", "Search for the first position with value at least 5. Move hi to mid on equality or greater, otherwise move lo to mid + 1. The boundaries meet at 1. Verify the index is in range and holds 5 before returning it."),
        ],
    ),
    # 60
    L(
        "Comparison bounds and algorithm choice",
        "A colleague claims to have a comparison sort that always orders a million arbitrary distinct keys in linear time. A decision tree lets us test the claim and explains when special information about the keys changes the answer.",
        [
            ("Count the outcomes", "For n distinguishable items with distinct keys there are n! possible relative orders. A deterministic comparison sort must distinguish all of them. With distinct keys a comparison between two items has two possible order outcomes. A binary decision tree of height h can separate at most 2ʰ leaves."),
            ("Turn counting into a lower bound", "Correctness requires 2ʰ ≥ n!, hence h ≥ ⌈log₂(n!)⌉. At least half the factors of n! are at least n/2. For even n this gives log₂(n!) ≥ (n/2) log₂(n/2), and the same asymptotic conclusion holds for odd n. Every comparison sort therefore has worst-case cost Ω(n log n)."),
            ("Compare guarantees", "Merge sort and heap sort meet the Θ(n log n) worst-case bound. Ordinary array merge sort is stable with a linear buffer. Heap sort uses constant extra element storage with iterative sift-down and is usually unstable. Quicksort has expected Θ(n log n) time with randomized pivots on distinct keys, and a quadratic worst case."),
            ("Exploit information when available", "Insertion sort can take Θ(n) on nearly ordered data with O(n) inversions. Counting sort uses integer keys in a known range of size k to index counters directly, achieving Θ(n + k) time. A stable version uses an output buffer. It operates outside the comparison-only model."),
            ("Choose around the workload", "One search on an unsorted sequence favours a linear scan. Many queries on a static array can justify sorting once and then using binary search. An equality dictionary with frequent updates can favour hashing, while range queries benefit from ordered data. Include memory, stability and the cost of updates in the decision."),
        ],
        """// Pseudocode for a stable counting sort, keys in [0, k)
count[0 .. k) = 0
for record in input:
    count[record.key] += 1
for i from 1 through k - 1:
    count[i] += count[i - 1]
for record in input visited from right to left:
    i = record.key
    count[i] -= 1
    output[count[i]] = record
return output""",
        ("Can a comparison sort always order five distinct records in six key comparisons? What changes if every key is a digit?", [
            "Five distinct records can appear in 5! = 120 relative orders. A comparison tree must distinguish all 120.",
            "Six comparisons permit at most 2⁶ = 64 leaves. Seven permit 128, so the lower bound is seven. The count alone does not construct an algorithm.",
            "For digit keys, a table of ten counters can record frequencies by direct indexing. Prefix sums identify where each digit’s records belong.",
            "Scanning records backward into an output buffer preserves ties. The work is Θ(n + 10) because this method uses key values as indices.",
        ]),
        ("Track the possible orders of three distinct keys A, B and C. Each label lists the keys from smallest to largest.", [
            (["ABC", "ACB", "BAC", "BCA", "CAB", "CBA"], [0, 1, 2, 3, 4, 5], "Before testing a pair, all 3! = 6 relative orders are possible."),
            (["ABC", "ACB", "CAB"], [0, 1, 2], "The comparison A < B is true. Keep the three orders in which A precedes B."),
            (["ACB", "CAB"], [0, 1], "The comparison B < C is false. C must precede B, which rules out ABC."),
            (["CAB"], [0], "The comparison A < C is false. Only C < A < B remains. This path used three comparisons."),
            (["2² = 4", "6 orders", "2³ = 8"], [1, 2], "Any tree limited to two comparisons has only four leaves. Some input must require at least three comparisons."),
        ]),
        [
            ("What lower bound does the leaf count give for four distinct keys?", "4! = 24 and 2⁴ = 16 < 24 ≤ 32 = 2⁵. At least five comparisons are necessary in the worst case."),
            ("A list of 100,000 events is already ordered except for 30 inverted pairs in total. Which simple sort has a useful bound?", "If the total inversion count is 30, insertion sort performs 30 shifts and a linear scan. Its Θ(n + I) work is close to linear. Merely counting adjacent descents would not establish this bound."),
            ("Choose a method for sorting large arbitrary records stably, then answering repeated range queries.", "A stable merge sort preserves tie order. Use an external merge if the records exceed memory. On a random-access sorted result, two binary boundary searches locate a range in O(log n), followed by linear time in the number of returned records."),
        ],
    ),
]
